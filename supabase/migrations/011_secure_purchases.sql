BEGIN;
CREATE TABLE public.security_rate_limits (
 scope TEXT NOT NULL,key TEXT NOT NULL,bucket TIMESTAMPTZ NOT NULL,attempts INTEGER NOT NULL,
 PRIMARY KEY(scope,key,bucket)
);
ALTER TABLE public.security_rate_limits ENABLE ROW LEVEL SECURITY;
CREATE INDEX security_limits_cleanup ON public.security_rate_limits(bucket);
REVOKE ALL ON public.security_rate_limits FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.consume_security_limit(p_scope TEXT,p_key TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE window_size INTERVAL; max_attempts INTEGER; used INTEGER; bucket_start TIMESTAMPTZ;
BEGIN
 CASE p_scope WHEN 'recovery_email' THEN window_size:=interval '1 hour'; max_attempts:=3;
 WHEN 'recovery_ip' THEN window_size:=interval '1 hour'; max_attempts:=20;
 WHEN 'reauth' THEN window_size:=interval '10 minutes'; max_attempts:=5;
 ELSE RAISE EXCEPTION 'Unknown security scope'; END CASE;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 128 THEN RAISE EXCEPTION 'Invalid security key'; END IF;
 bucket_start:=date_bin(window_size,now(),'2000-01-01'::timestamptz);
 INSERT INTO public.security_rate_limits(scope,key,bucket,attempts) VALUES(p_scope,p_key,bucket_start,1)
 ON CONFLICT(scope,key,bucket) DO UPDATE SET attempts=security_rate_limits.attempts+1 RETURNING attempts INTO used;
 DELETE FROM public.security_rate_limits WHERE bucket<now()-interval '2 days';
 RETURN used<=max_attempts;
END; $$;
CREATE FUNCTION public.release_verified_attempt(p_key TEXT) RETURNS VOID
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 UPDATE public.security_rate_limits SET attempts=greatest(attempts-1,0) WHERE scope='reauth' AND key=p_key AND bucket=date_bin(interval '10 minutes',now(),'2000-01-01'::timestamptz);
$$;
REVOKE ALL ON FUNCTION public.release_verified_attempt(TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.release_verified_attempt(TEXT) TO service_role;
CREATE FUNCTION public.is_verified_session(p_session_id UUID,p_user_id UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM auth.sessions WHERE id=p_session_id AND user_id=p_user_id);
$$;
CREATE FUNCTION public.record_security_event(p_actor UUID,p_shop_id UUID,p_action TEXT,p_details JSONB) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_action NOT IN ('STAMP_DENIED','REAUTH_DENIED','EMAIL_CHANGE_REQUEST','DELETE_REQUEST','PASSWORD_RESET') THEN RAISE EXCEPTION 'Invalid event'; END IF;
 INSERT INTO public.audit_events(actor_id,shop_id,entity,operation,after_data) VALUES(p_actor,p_shop_id,'security',p_action,p_details);
END; $$;
REVOKE ALL ON FUNCTION public.consume_security_limit(TEXT,TEXT),public.is_verified_session(UUID,UUID),public.record_security_event(UUID,UUID,TEXT,JSONB) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_security_limit(TEXT,TEXT),public.is_verified_session(UUID,UUID),public.record_security_event(UUID,UUID,TEXT,JSONB) TO service_role;

CREATE FUNCTION public.branch_is_licensed(p_shop_id UUID,p_branch_id UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_branch_id IN (SELECT b.id FROM public.branches b WHERE b.shop_id=p_shop_id AND b.is_active
 ORDER BY b.is_primary DESC,b.created_at,b.id LIMIT (SELECT p.branch_limit FROM public.merchant_subscriptions s JOIN public.subscription_plans p ON p.key=s.plan_key WHERE s.shop_id=p_shop_id AND s.status='active'));
$$;
REVOKE ALL ON FUNCTION public.branch_is_licensed(UUID,UUID) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.secure_award_purchase(p_actor UUID,p_shop_id UUID,p_branch_id UUID,p_customer TEXT,p_receipt TEXT,p_campaign_id UUID DEFAULT NULL)
RETURNS TABLE(transaction_id UUID,total_stamps INTEGER)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE customer UUID; receipt TEXT:=upper(trim(p_receipt)); campaign UUID; stamp_count INTEGER:=1; tx UUID; balance INTEGER; key UUID; allowed INTEGER;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=p_shop_id AND user_id=p_actor AND (role='owner' OR (role='cashier' AND branch_id=p_branch_id))) THEN RAISE EXCEPTION 'You are not authorized for this branch'; END IF;
 IF NOT public.shop_has_feature(p_shop_id,'stamp_awarding') OR NOT coalesce(public.branch_is_licensed(p_shop_id,p_branch_id),false) THEN RAISE EXCEPTION 'An active membership and eligible branch are required'; END IF;
 IF receipt IS NULL OR length(receipt) NOT BETWEEN 4 AND 80 THEN RAISE EXCEPTION 'Enter a receipt reference of 4–80 characters'; END IF;
 SELECT id INTO customer FROM public.profiles WHERE id::text=lower(trim(p_customer)) OR customer_code=upper(trim(p_customer)) OR username=lower(ltrim(trim(p_customer),'@'));
 IF customer IS NULL THEN RAISE EXCEPTION 'Customer not found. Check their QR or username'; END IF;
 IF customer=p_actor THEN RAISE EXCEPTION 'Another staff member must verify your own purchase'; END IF;
 SELECT p.campaign_limit INTO allowed FROM public.merchant_subscriptions s JOIN public.subscription_plans p ON p.key=s.plan_key WHERE s.shop_id=p_shop_id AND s.status='active';
 IF p_campaign_id IS NOT NULL THEN
   SELECT r.id,r.stamps_per_visit INTO campaign,stamp_count FROM public.rewards r
   WHERE r.id=p_campaign_id AND r.shop_id=p_shop_id AND r.is_active AND (r.starts_at IS NULL OR r.starts_at<=now()) AND (r.ends_at IS NULL OR r.ends_at>now())
   AND r.id IN (SELECT id FROM public.rewards WHERE shop_id=p_shop_id AND is_active ORDER BY created_at,id LIMIT allowed);
   IF campaign IS NULL THEN RAISE EXCEPTION 'This loyalty campaign is not currently available'; END IF;
   IF stamp_count>1 AND NOT public.shop_has_feature(p_shop_id,'enhanced_customization') THEN RAISE EXCEPTION 'This campaign stamp quantity requires Digi Premium or Gold. Choose a standard purchase or update the campaign'; END IF;
 END IF;
 INSERT INTO public.loyalty_accounts(shop_id,customer_id) VALUES(p_shop_id,customer) ON CONFLICT(shop_id,customer_id) DO NOTHING;
 SELECT analytics_key INTO key FROM public.loyalty_accounts WHERE shop_id=p_shop_id AND customer_id=customer;
 INSERT INTO public.purchase_transactions(shop_id,branch_id,customer_id,customer_key,cashier_id,receipt_reference,campaign_id,stamps_awarded)
 VALUES(p_shop_id,p_branch_id,customer,key,p_actor,receipt,campaign,stamp_count) RETURNING id INTO tx;
 UPDATE public.loyalty_accounts SET stamps=stamps+stamp_count,updated_at=now() WHERE shop_id=p_shop_id AND customer_id=customer RETURNING stamps INTO balance;
 INSERT INTO public.audit_events(actor_id,entity,record_id,shop_id,operation,after_data)
 VALUES(p_actor,'verified_purchases',tx,p_shop_id,'AWARDED',jsonb_build_object('branch_id',p_branch_id,'customer_key',key,'receipt',receipt,'stamps',stamp_count,'status','verified'));
 RETURN QUERY SELECT tx,balance;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'This receipt has already been credited at this branch';
END; $$;
REVOKE ALL ON FUNCTION public.secure_award_purchase(UUID,UUID,UUID,TEXT,TEXT,UUID) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.secure_award_purchase(UUID,UUID,UUID,TEXT,TEXT,UUID) TO service_role;

-- Closing these grants is essential: a browser password field alone is not security.
REVOKE ALL ON FUNCTION public.award_purchase_stamp(UUID,UUID,TEXT),public.award_purchase_stamp_by_code(UUID,TEXT,TEXT),public.award_purchase_stamp_by_username(UUID,TEXT,TEXT) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.save_loyalty_campaign(p_shop_id UUID,p_id UUID,p_title TEXT,p_target INTEGER,p_active BOOLEAN,p_stamps INTEGER,p_starts_at TIMESTAMPTZ,p_ends_at TIMESTAMPTZ) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result UUID; allowed INTEGER;
BEGIN
 PERFORM public.require_shop_feature(p_shop_id,'custom_rewards');
 PERFORM pg_catalog.pg_advisory_xact_lock(hashtextextended(p_shop_id::text,12));
 SELECT p.campaign_limit INTO allowed FROM public.merchant_subscriptions s JOIN public.subscription_plans p ON p.key=s.plan_key WHERE s.shop_id=p_shop_id AND s.status='active';
 IF p_active AND NOT EXISTS(SELECT 1 FROM public.rewards WHERE id=p_id AND shop_id=p_shop_id AND is_active)
 AND (SELECT count(*) FROM public.rewards WHERE shop_id=p_shop_id AND is_active)>=allowed THEN RAISE EXCEPTION 'Your plan loyalty campaign limit has been reached'; END IF;
 IF p_active AND p_stamps>1 AND NOT public.shop_has_feature(p_shop_id,'enhanced_customization') THEN RAISE EXCEPTION 'Multiple stamps per visit requires Digi Premium or Gold'; END IF;
 IF p_title IS NULL OR length(trim(p_title)) NOT BETWEEN 1 AND 120 OR p_target IS NULL OR p_target NOT BETWEEN 1 AND 100 OR p_active IS NULL THEN RAISE EXCEPTION 'Enter a campaign title and a target of 1–100 stamps'; END IF;
 IF p_id IS NULL THEN
 INSERT INTO public.rewards(shop_id,title,required_stamps,is_active,stamps_per_visit,starts_at,ends_at) VALUES(p_shop_id,trim(p_title),p_target,p_active,p_stamps,p_starts_at,p_ends_at) RETURNING id INTO result;
 ELSE UPDATE public.rewards SET title=trim(p_title),required_stamps=p_target,is_active=p_active,stamps_per_visit=p_stamps,starts_at=p_starts_at,ends_at=p_ends_at WHERE shop_id=p_shop_id AND id=p_id RETURNING id INTO result; END IF;
 IF result IS NULL THEN RAISE EXCEPTION 'Campaign not found'; END IF; RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.save_loyalty_campaign(UUID,UUID,TEXT,INTEGER,BOOLEAN,INTEGER,TIMESTAMPTZ,TIMESTAMPTZ) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_loyalty_campaign(UUID,UUID,TEXT,INTEGER,BOOLEAN,INTEGER,TIMESTAMPTZ,TIMESTAMPTZ) TO authenticated;
-- Keep the old editor destination, but enforce the same centralized campaign limits.
CREATE OR REPLACE FUNCTION public.save_shop_reward(p_shop_id UUID,p_reward_id UUID,p_title TEXT,p_required_stamps INTEGER,p_is_active BOOLEAN) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current_row public.rewards;
BEGIN
 SELECT * INTO current_row FROM public.rewards WHERE id=p_reward_id AND shop_id=p_shop_id;
 RETURN public.save_loyalty_campaign(p_shop_id,p_reward_id,p_title,p_required_stamps,p_is_active,coalesce(current_row.stamps_per_visit,1),current_row.starts_at,current_row.ends_at);
END; $$;
COMMIT;
