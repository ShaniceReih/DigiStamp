-- Extend the existing business/loyalty model. No accounts or balances are replaced.
BEGIN;
CREATE TABLE public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
  address TEXT NOT NULL DEFAULT '' CHECK (length(address) <= 500),
  is_primary BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, shop_id)
);
CREATE UNIQUE INDEX branches_one_primary ON public.branches(shop_id) WHERE is_primary;
INSERT INTO public.branches(shop_id,name,address,is_primary)
SELECT id,'Main location',coalesce(address,''),true FROM public.shops;
ALTER TABLE public.shop_staff ADD COLUMN branch_id UUID;
ALTER TABLE public.shop_staff ADD FOREIGN KEY (branch_id,shop_id) REFERENCES public.branches(id,shop_id);
UPDATE public.shop_staff s SET branch_id = b.id FROM public.branches b WHERE b.shop_id=s.shop_id AND b.is_primary AND s.role='cashier';
CREATE FUNCTION public.default_staff_branch() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.role='owner' THEN NEW.branch_id:=NULL;
  ELSIF NEW.branch_id IS NULL THEN SELECT id INTO NEW.branch_id FROM public.branches WHERE shop_id=NEW.shop_id AND is_primary; END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.default_staff_branch() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER default_staff_branch BEFORE INSERT OR UPDATE ON public.shop_staff FOR EACH ROW EXECUTE FUNCTION public.default_staff_branch();
ALTER TABLE public.shop_staff ADD CONSTRAINT staff_branch_scope CHECK ((role='owner' AND branch_id IS NULL) OR (role='cashier' AND branch_id IS NOT NULL));

CREATE FUNCTION public.is_shop_owner(p_shop_id UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=p_shop_id AND user_id=(SELECT auth.uid()) AND role='owner');
$$;
CREATE FUNCTION public.can_access_branch(p_shop_id UUID,p_branch_id UUID) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=p_shop_id AND user_id=(SELECT auth.uid()) AND (role='owner' OR branch_id=p_branch_id));
$$;
REVOKE ALL ON FUNCTION public.is_shop_owner(UUID),public.can_access_branch(UUID,UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_shop_owner(UUID),public.can_access_branch(UUID,UUID) TO authenticated;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.branches FROM anon,authenticated;
GRANT SELECT ON public.branches TO authenticated;
CREATE POLICY branches_read ON public.branches FOR SELECT TO authenticated USING(public.can_access_branch(shop_id,id) OR public.is_platform_admin());

ALTER TABLE public.loyalty_accounts ADD COLUMN analytics_key UUID NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE public.purchase_transactions ADD COLUMN branch_id UUID, ADD COLUMN campaign_id UUID,
  ADD COLUMN customer_key UUID, ADD COLUMN status TEXT NOT NULL DEFAULT 'verified' CHECK(status='verified');
UPDATE public.purchase_transactions t SET branch_id=b.id FROM public.branches b WHERE b.shop_id=t.shop_id AND b.is_primary;
UPDATE public.purchase_transactions t SET customer_key=l.analytics_key FROM public.loyalty_accounts l WHERE l.shop_id=t.shop_id AND l.customer_id=t.customer_id;
ALTER TABLE public.purchase_transactions ALTER COLUMN branch_id SET NOT NULL;
ALTER TABLE public.purchase_transactions ADD FOREIGN KEY (branch_id,shop_id) REFERENCES public.branches(id,shop_id);
ALTER TABLE public.purchase_transactions ADD FOREIGN KEY (shop_id,campaign_id) REFERENCES public.rewards(shop_id,id);
ALTER TABLE public.purchase_transactions DROP CONSTRAINT purchase_transactions_stamps_awarded_check;
ALTER TABLE public.purchase_transactions ADD CHECK (stamps_awarded BETWEEN 1 AND 10);
-- Receipts are unique within a location; historic receipts remain untouched.
ALTER TABLE public.purchase_transactions DROP CONSTRAINT purchase_transactions_shop_id_receipt_reference_key;
CREATE UNIQUE INDEX purchases_branch_receipt ON public.purchase_transactions(branch_id,upper(trim(receipt_reference)));
CREATE INDEX purchases_business_period ON public.purchase_transactions(shop_id,created_at,customer_key);
CREATE INDEX purchases_branch_period ON public.purchase_transactions(branch_id,created_at);
ALTER TABLE public.rewards ADD COLUMN starts_at TIMESTAMPTZ, ADD COLUMN ends_at TIMESTAMPTZ,
  ADD COLUMN stamps_per_visit INTEGER NOT NULL DEFAULT 1 CHECK(stamps_per_visit BETWEEN 1 AND 10);
ALTER TABLE public.rewards ADD CHECK(ends_at IS NULL OR starts_at IS NULL OR ends_at>starts_at);

-- Staff see only purchases and balances from their assigned branch. Owners retain business access.
DROP POLICY "Read permitted purchases" ON public.purchase_transactions;
CREATE POLICY purchases_read ON public.purchase_transactions FOR SELECT TO authenticated
USING(customer_id=(SELECT auth.uid()) OR public.can_access_branch(shop_id,branch_id));
DROP POLICY "Read permitted loyalty accounts" ON public.loyalty_accounts;
CREATE POLICY loyalty_read ON public.loyalty_accounts FOR SELECT TO authenticated
USING(customer_id=(SELECT auth.uid()) OR public.is_shop_owner(shop_id));
DROP POLICY "Read permitted redemptions" ON public.reward_redemptions;
CREATE POLICY redemptions_read ON public.reward_redemptions FOR SELECT TO authenticated
USING(customer_id=(SELECT auth.uid()) OR cashier_id=(SELECT auth.uid()) OR public.is_shop_owner(shop_id));

CREATE TABLE public.subscription_plans (
  key TEXT PRIMARY KEY CHECK(key IN ('basic','premium','gold')),
  name TEXT NOT NULL,
  monthly_price INTEGER NOT NULL CHECK(monthly_price>=0),
  features TEXT[] NOT NULL,
  branch_limit INTEGER NOT NULL CHECK(branch_limit BETWEEN 1 AND 1000),
  campaign_limit INTEGER NOT NULL CHECK(campaign_limit BETWEEN 1 AND 1000)
);
INSERT INTO public.subscription_plans VALUES
('basic','Digi Basic',799,ARRAY['loyalty_read','stamp_awarding','custom_branding','custom_rewards','analytics_basic','feedback'],1,1),
('premium','Digi Premium',1299,ARRAY['loyalty_read','stamp_awarding','custom_branding','custom_rewards','analytics_basic','feedback','enhanced_customization','multiple_campaigns','analytics_frequency','analytics_campaigns','csv_reports'],1,5),
('gold','Digi Gold',1999,ARRAY['loyalty_read','stamp_awarding','custom_branding','custom_rewards','analytics_basic','feedback','enhanced_customization','multiple_campaigns','analytics_frequency','analytics_campaigns','csv_reports','analytics_inactivity','analytics_branches','branch_management','mini_games','advanced_promotions'],10,20);
CREATE TABLE public.merchant_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  plan_key TEXT NOT NULL REFERENCES public.subscription_plans(key),
  kind TEXT NOT NULL CHECK(kind IN ('complimentary','manual','paid')),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','cancelled','superseded')),
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  grace_until TIMESTAMPTZ,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK(ends_at IS NULL OR ends_at>starts_at),
  CHECK(grace_until IS NULL OR (ends_at IS NOT NULL AND grace_until>=ends_at AND grace_until<=ends_at+interval '7 days'))
);
CREATE UNIQUE INDEX subscription_one_current ON public.merchant_subscriptions(shop_id) WHERE status='active';
CREATE UNIQUE INDEX subscription_one_complimentary ON public.merchant_subscriptions(shop_id) WHERE kind='complimentary';
INSERT INTO public.merchant_subscriptions(shop_id,plan_key,kind,status,starts_at,ends_at,reason)
SELECT shop_id,'premium',CASE WHEN status='active' THEN 'manual' ELSE 'complimentary' END,
 CASE WHEN status='disabled' THEN 'cancelled' ELSE 'active' END,
 CASE WHEN status='active' THEN now() ELSE trial_ends_at-interval '1 month' END,
 CASE WHEN status='active' THEN NULL ELSE trial_ends_at END,
 'Migrated existing customization access; no payment inferred' FROM public.shop_feature_access;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.subscription_plans,public.merchant_subscriptions FROM anon,authenticated;
GRANT SELECT ON public.subscription_plans,public.merchant_subscriptions TO authenticated;
CREATE POLICY plans_read ON public.subscription_plans FOR SELECT TO authenticated USING(true);
CREATE POLICY subscriptions_read ON public.merchant_subscriptions FOR SELECT TO authenticated USING(public.is_shop_owner(shop_id) OR public.is_platform_admin());
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.merchant_subscriptions FOR EACH ROW EXECUTE FUNCTION public.record_audit_event();
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE OR DELETE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.record_audit_event();

CREATE FUNCTION public.shop_has_feature(p_shop_id UUID,p_feature TEXT,p_write BOOLEAN DEFAULT true) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.merchant_subscriptions s JOIN public.subscription_plans p ON p.key=s.plan_key
 WHERE s.shop_id=p_shop_id AND s.status='active' AND s.starts_at<=now() AND p_feature=ANY(p.features)
 AND (s.ends_at IS NULL OR s.ends_at>now() OR (NOT p_write AND s.grace_until>now())));
$$;
REVOKE ALL ON FUNCTION public.shop_has_feature(UUID,TEXT,BOOLEAN) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.require_shop_feature(p_shop_id UUID,p_feature TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.is_shop_owner(p_shop_id) THEN RAISE EXCEPTION 'Only this business owner can perform this action'; END IF;
 IF NOT public.shop_has_feature(p_shop_id,p_feature) THEN RAISE EXCEPTION 'Your current membership does not include this feature. Review Subscription.'; END IF;
END; $$;
CREATE FUNCTION public.require_report_feature(p_shop_id UUID,p_feature TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.is_shop_owner(p_shop_id) THEN RAISE EXCEPTION 'Business owner access required'; END IF;
 IF NOT public.shop_has_feature(p_shop_id,p_feature,false) THEN RAISE EXCEPTION 'This report requires an eligible active membership'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.require_report_feature(UUID,TEXT) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.get_shop_subscription(p_shop_id UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=p_shop_id AND user_id=(SELECT auth.uid())) AND NOT public.is_platform_admin() THEN RAISE EXCEPTION 'Business access required'; END IF;
 SELECT to_jsonb(s)||jsonb_build_object('plan',to_jsonb(p),'read_only',NOT(s.status='active' AND s.starts_at<=now() AND (s.ends_at IS NULL OR s.ends_at>now())),
 'features',CASE WHEN s.status='active' AND s.starts_at<=now() AND (s.ends_at IS NULL OR greatest(s.ends_at,s.grace_until)>now()) THEN to_jsonb(p.features) ELSE '[]'::jsonb END)
 INTO result FROM public.merchant_subscriptions s JOIN public.subscription_plans p ON p.key=s.plan_key
 WHERE shop_id=p_shop_id ORDER BY (status='active') DESC,s.created_at DESC,s.id DESC LIMIT 1;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.get_shop_subscription(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_shop_subscription(UUID) TO authenticated;

CREATE FUNCTION public.admin_assign_subscription(p_shop_id UUID,p_plan TEXT,p_kind TEXT,p_ends_at TIMESTAMPTZ,p_reason TEXT,p_grace_days INTEGER DEFAULT 0) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result UUID; expiry TIMESTAMPTZ;
BEGIN
 PERFORM public.require_platform_admin();
 PERFORM pg_catalog.pg_advisory_xact_lock(hashtextextended(p_shop_id::text,10));
 IF p_kind IS NULL OR p_kind NOT IN ('complimentary','manual','paid') OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 OR p_grace_days NOT BETWEEN 0 AND 7 OR p_grace_days IS NULL THEN RAISE EXCEPTION 'Choose a valid membership and audit reason'; END IF;
 IF p_kind='complimentary' AND p_plan<>'premium' THEN RAISE EXCEPTION 'Complimentary membership is Digi Premium'; END IF;
 IF p_kind='complimentary' AND EXISTS(SELECT 1 FROM public.merchant_subscriptions WHERE shop_id=p_shop_id AND kind='complimentary') THEN RAISE EXCEPTION 'This business has already received its complimentary membership'; END IF;
 expiry:=CASE WHEN p_kind='complimentary' THEN now()+interval '1 month' ELSE p_ends_at END;
 IF expiry IS NULL OR expiry<=now() THEN RAISE EXCEPTION 'An expiration date in the future is required'; END IF;
 PERFORM set_config('app.audit_reason',trim(p_reason),true);
 UPDATE public.merchant_subscriptions SET status='superseded' WHERE shop_id=p_shop_id AND status='active';
 INSERT INTO public.merchant_subscriptions(shop_id,plan_key,kind,ends_at,grace_until,assigned_by,reason)
 VALUES(p_shop_id,p_plan,p_kind,expiry,expiry+make_interval(days=>p_grace_days),(SELECT auth.uid()),trim(p_reason)) RETURNING id INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.admin_assign_subscription(UUID,TEXT,TEXT,TIMESTAMPTZ,TEXT,INTEGER) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_subscription(UUID,TEXT,TEXT,TIMESTAMPTZ,TEXT,INTEGER) TO authenticated;

CREATE FUNCTION public.admin_configure_plan(p_key TEXT,p_branch_limit INTEGER,p_campaign_limit INTEGER,p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.require_platform_admin();
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Enter an audit reason'; END IF;
 UPDATE public.subscription_plans SET branch_limit=p_branch_limit,campaign_limit=p_campaign_limit WHERE key=p_key;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown plan'; END IF;
 INSERT INTO public.audit_events(actor_id,entity,operation,after_data,reason) VALUES((SELECT auth.uid()),'subscription_plans','CONFIGURE',jsonb_build_object('plan',p_key,'branch_limit',p_branch_limit,'campaign_limit',p_campaign_limit),p_reason);
END; $$;
REVOKE ALL ON FUNCTION public.admin_configure_plan(TEXT,INTEGER,INTEGER,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_configure_plan(TEXT,INTEGER,INTEGER,TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.start_shop_trial() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.branches(shop_id,name,address,is_primary) VALUES(NEW.id,'Main location',coalesce(NEW.address,''),true);
 -- New complimentary memberships require an administrator grant.
 INSERT INTO public.shop_feature_access(shop_id,status,trial_ends_at) VALUES(NEW.id,'disabled',now());
 RETURN NEW;
END; $$;
CREATE FUNCTION public.save_branch(p_shop_id UUID,p_id UUID,p_name TEXT,p_address TEXT,p_active BOOLEAN) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result UUID; allowed INTEGER;
BEGIN
 PERFORM public.require_shop_feature(p_shop_id,'branch_management');
 PERFORM pg_catalog.pg_advisory_xact_lock(hashtextextended(p_shop_id::text,11));
 IF p_active IS NULL THEN RAISE EXCEPTION 'Choose branch availability'; END IF;
 SELECT p.branch_limit INTO allowed FROM public.merchant_subscriptions s JOIN public.subscription_plans p ON p.key=s.plan_key WHERE s.shop_id=p_shop_id AND s.status='active';
 IF p_active AND NOT EXISTS(SELECT 1 FROM public.branches WHERE id=p_id AND shop_id=p_shop_id AND is_active) AND (SELECT count(*) FROM public.branches WHERE shop_id=p_shop_id AND is_active)>=allowed THEN RAISE EXCEPTION 'Your plan branch limit has been reached'; END IF;
 IF p_id IS NULL THEN INSERT INTO public.branches(shop_id,name,address,is_active) VALUES(p_shop_id,trim(p_name),trim(coalesce(p_address,'')),p_active) RETURNING id INTO result;
 ELSE UPDATE public.branches SET name=trim(p_name),address=trim(coalesce(p_address,'')),is_active=p_active WHERE id=p_id AND shop_id=p_shop_id RETURNING id INTO result; END IF;
 IF result IS NULL THEN RAISE EXCEPTION 'Branch not found'; END IF;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.save_branch(UUID,UUID,TEXT,TEXT,BOOLEAN) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_branch(UUID,UUID,TEXT,TEXT,BOOLEAN) TO authenticated;
CREATE FUNCTION public.manage_branch_staff(p_shop_id UUID,p_branch_id UUID,p_username TEXT,p_remove BOOLEAN DEFAULT false) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE person UUID;
BEGIN
 IF NOT public.is_shop_owner(p_shop_id) THEN RAISE EXCEPTION 'Business owner access required'; END IF;
 IF NOT public.shop_has_feature(p_shop_id,'stamp_awarding') THEN RAISE EXCEPTION 'An active membership is required'; END IF;
 IF p_remove IS NULL THEN RAISE EXCEPTION 'Choose a staff action'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.branches WHERE id=p_branch_id AND shop_id=p_shop_id AND (p_remove OR is_active)) THEN RAISE EXCEPTION 'Choose an active branch'; END IF;
 SELECT id INTO person FROM public.profiles WHERE username=lower(trim(p_username));
 IF person IS NULL THEN RAISE EXCEPTION 'Account not found'; END IF;
 IF EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=p_shop_id AND user_id=person AND role='owner') THEN RAISE EXCEPTION 'Owner assignments must be managed by an administrator'; END IF;
 IF p_remove THEN DELETE FROM public.shop_staff WHERE shop_id=p_shop_id AND user_id=person AND role='cashier';
 ELSE INSERT INTO public.shop_staff(shop_id,user_id,role,branch_id) VALUES(p_shop_id,person,'cashier',p_branch_id)
 ON CONFLICT(shop_id,user_id) DO UPDATE SET branch_id=excluded.branch_id; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.manage_branch_staff(UUID,UUID,TEXT,BOOLEAN) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_branch_staff(UUID,UUID,TEXT,BOOLEAN) TO authenticated;

CREATE TABLE public.customization_requests (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),shop_id UUID NOT NULL REFERENCES public.shops(id),
 requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
 service TEXT NOT NULL CHECK(service IN ('Advanced business customization','On-site staff training','Specialized system configuration')),
 details TEXT NOT NULL CHECK(length(trim(details)) BETWEEN 10 AND 2000),fee INTEGER NOT NULL DEFAULT 1500 CHECK(fee=1500),
 status TEXT NOT NULL DEFAULT 'requested' CHECK(status IN ('requested','in_review','scheduled','completed','cancelled')),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.customization_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customization_requests FROM anon,authenticated;
GRANT SELECT ON public.customization_requests TO authenticated;
CREATE POLICY service_requests_read ON public.customization_requests FOR SELECT TO authenticated USING(public.is_shop_owner(shop_id) OR public.is_platform_admin());
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE ON public.customization_requests FOR EACH ROW EXECUTE FUNCTION public.record_audit_event();
CREATE FUNCTION public.request_customization(p_shop_id UUID,p_service TEXT,p_details TEXT) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result UUID;
BEGIN
 IF NOT public.is_shop_owner(p_shop_id) THEN RAISE EXCEPTION 'Business owner access required'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(hashtextextended(p_shop_id::text,16));
 IF (SELECT count(*) FROM public.customization_requests WHERE shop_id=p_shop_id AND created_at>now()-interval '1 day')>=3 THEN RAISE EXCEPTION 'Please wait before sending another request'; END IF;
 INSERT INTO public.customization_requests(shop_id,requested_by,service,details) VALUES(p_shop_id,(SELECT auth.uid()),p_service,trim(p_details)) RETURNING id INTO result; RETURN result;
END; $$;
CREATE FUNCTION public.admin_update_service(p_id UUID,p_status TEXT,p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.require_platform_admin();
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Enter an audit reason'; END IF;
 PERFORM set_config('app.audit_reason',p_reason,true);
 UPDATE public.customization_requests SET status=p_status WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Request not found'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.request_customization(UUID,TEXT,TEXT),public.admin_update_service(UUID,TEXT,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_customization(UUID,TEXT,TEXT),public.admin_update_service(UUID,TEXT,TEXT) TO authenticated;
COMMIT;
