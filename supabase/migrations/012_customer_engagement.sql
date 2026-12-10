BEGIN;
CREATE TABLE public.customer_feedback (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),shop_id UUID NOT NULL REFERENCES public.shops(id),
 branch_id UUID NOT NULL,visit_id UUID NOT NULL UNIQUE REFERENCES public.purchase_transactions(id),
 customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),body TEXT CHECK(length(body)<=2000),
 reviewed_at TIMESTAMPTZ,reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),FOREIGN KEY(branch_id,shop_id) REFERENCES public.branches(id,shop_id)
);
CREATE INDEX feedback_business_date ON public.customer_feedback(shop_id,created_at DESC);
ALTER TABLE public.customer_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_feedback FROM anon,authenticated;
GRANT SELECT ON public.customer_feedback TO authenticated;
CREATE POLICY feedback_read ON public.customer_feedback FOR SELECT TO authenticated USING(customer_id=(SELECT auth.uid()) OR public.is_shop_owner(shop_id) OR public.is_platform_admin());
CREATE FUNCTION public.submit_feedback(p_visit_id UUID,p_rating INTEGER,p_body TEXT DEFAULT '') RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE visit public.purchase_transactions; result UUID; caller UUID:=(SELECT auth.uid());
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'Sign in to leave feedback'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(hashtextextended(caller::text,14));
 SELECT * INTO visit FROM public.purchase_transactions WHERE id=p_visit_id AND customer_id=caller;
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose one of your verified purchases'; END IF;
 IF NOT public.shop_has_feature(visit.shop_id,'feedback') THEN RAISE EXCEPTION 'Feedback is not currently available for this business'; END IF;
 IF (SELECT count(*) FROM public.customer_feedback WHERE customer_id=caller AND created_at>now()-interval '1 day')>=10 THEN RAISE EXCEPTION 'Please wait before sending more feedback'; END IF;
 INSERT INTO public.customer_feedback(shop_id,branch_id,visit_id,customer_id,rating,body) VALUES(visit.shop_id,visit.branch_id,p_visit_id,caller,p_rating,nullif(trim(p_body),'')) RETURNING id INTO result;
 RETURN result;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Feedback has already been submitted for this purchase';
END; $$;
CREATE FUNCTION public.review_feedback(p_id UUID) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE business UUID;
BEGIN
 SELECT shop_id INTO business FROM public.customer_feedback WHERE id=p_id;
 PERFORM public.require_shop_feature(business,'feedback');
 UPDATE public.customer_feedback SET reviewed_at=now(),reviewed_by=(SELECT auth.uid()) WHERE id=p_id;
END; $$;
CREATE FUNCTION public.merchant_feedback(p_shop_id UUID,p_start DATE,p_end DATE,p_branch_id UUID DEFAULT NULL,p_rating INTEGER DEFAULT NULL,p_page INTEGER DEFAULT 0) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB;
BEGIN
 PERFORM public.require_report_feature(p_shop_id,'feedback');
 IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR p_end-p_start>366 OR p_page IS NULL OR p_page<0 OR (p_rating IS NOT NULL AND p_rating NOT BETWEEN 1 AND 5) THEN RAISE EXCEPTION 'Choose valid feedback filters'; END IF;
 IF p_branch_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.branches WHERE id=p_branch_id AND shop_id=p_shop_id) THEN RAISE EXCEPTION 'Branch not found'; END IF;
 WITH filtered AS (SELECT f.*,b.name AS branch FROM public.customer_feedback f JOIN public.branches b ON b.id=f.branch_id WHERE f.shop_id=p_shop_id AND (p_branch_id IS NULL OR f.branch_id=p_branch_id)
 AND f.created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND f.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila' AND (p_rating IS NULL OR f.rating=p_rating))
 SELECT jsonb_build_object('total',(SELECT count(*) FROM filtered),'average',(SELECT round(avg(rating),2) FROM filtered),
 'distribution',(SELECT jsonb_agg(jsonb_build_object('rating',rating,'count',count)) FROM (SELECT g AS rating,count(f.id) AS count FROM generate_series(1,5) g LEFT JOIN filtered f ON f.rating=g GROUP BY g ORDER BY g) bins),
 'rows',coalesce((SELECT jsonb_agg(to_jsonb(x)-'customer_id'-'reviewed_by') FROM (SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT 50 OFFSET p_page*50) x),'[]'::jsonb)) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.submit_feedback(UUID,INTEGER,TEXT),public.review_feedback(UUID),public.merchant_feedback(UUID,DATE,DATE,UUID,INTEGER,INTEGER) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.submit_feedback(UUID,INTEGER,TEXT),public.review_feedback(UUID),public.merchant_feedback(UUID,DATE,DATE,UUID,INTEGER,INTEGER) TO authenticated;

CREATE TABLE public.game_campaigns (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),shop_id UUID NOT NULL REFERENCES public.shops(id),branch_id UUID,
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 100),
 color TEXT NOT NULL DEFAULT '#995F2F' CHECK(color~'^#[0-9A-Fa-f]{6}$'),
 paper_color TEXT NOT NULL DEFAULT '#E4D6A9' CHECK(paper_color~'^#[0-9A-Fa-f]{6}$'),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','active','paused','ended')),
 starts_at TIMESTAMPTZ NOT NULL,ends_at TIMESTAMPTZ NOT NULL,
 requires_visit BOOLEAN NOT NULL DEFAULT true,max_spins INTEGER NOT NULL DEFAULT 1 CHECK(max_spins BETWEEN 1 AND 20),
 spins_per_visit INTEGER NOT NULL DEFAULT 1 CHECK(spins_per_visit BETWEEN 1 AND 3),
 reward_valid_days INTEGER NOT NULL DEFAULT 30 CHECK(reward_valid_days BETWEEN 1 AND 90),
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),CHECK(ends_at>starts_at),
 FOREIGN KEY(branch_id,shop_id) REFERENCES public.branches(id,shop_id)
);
CREATE TABLE public.game_prizes (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),campaign_id UUID NOT NULL REFERENCES public.game_campaigns(id),
 name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80),description TEXT NOT NULL DEFAULT '' CHECK(length(description)<=500),
 kind TEXT NOT NULL CHECK(kind IN ('stamp','perk','none')),stamp_amount INTEGER NOT NULL DEFAULT 1 CHECK(stamp_amount BETWEEN 1 AND 5),
 weight INTEGER NOT NULL CHECK(weight BETWEEN 1 AND 10000),quantity INTEGER CHECK(quantity BETWEEN 1 AND 1000000),
 awarded_count INTEGER NOT NULL DEFAULT 0 CHECK(awarded_count>=0),position INTEGER NOT NULL CHECK(position BETWEEN 0 AND 23),
 UNIQUE(campaign_id,position),UNIQUE(campaign_id,id),CHECK(quantity IS NULL OR awarded_count<=quantity)
);
CREATE TABLE public.game_spins (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),campaign_id UUID NOT NULL REFERENCES public.game_campaigns(id),
 shop_id UUID NOT NULL REFERENCES public.shops(id),branch_id UUID,
 customer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,customer_key UUID,
 visit_id UUID REFERENCES public.purchase_transactions(id),prize_id UUID NOT NULL,
 client_request_id UUID NOT NULL,outcome JSONB NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('won','not_won','applied','claimed')),
 expires_at TIMESTAMPTZ NOT NULL,claimed_at TIMESTAMPTZ,claimed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),UNIQUE(customer_id,client_request_id),
 FOREIGN KEY(branch_id,shop_id) REFERENCES public.branches(id,shop_id),
 FOREIGN KEY(campaign_id,prize_id) REFERENCES public.game_prizes(campaign_id,id)
);
CREATE INDEX game_spins_campaign_customer ON public.game_spins(campaign_id,customer_id,visit_id);
CREATE INDEX game_spins_business_date ON public.game_spins(shop_id,created_at);
ALTER TABLE public.game_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_prizes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_spins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.game_campaigns,public.game_prizes,public.game_spins FROM anon,authenticated;
GRANT SELECT ON public.game_campaigns,public.game_prizes,public.game_spins TO authenticated;
CREATE POLICY games_read ON public.game_campaigns FOR SELECT TO authenticated USING(public.is_shop_owner(shop_id) OR public.is_platform_admin());
-- No public/browser direct prize reads: the customer RPC exposes only display terms, never stock counters.
CREATE POLICY prizes_owner_read ON public.game_prizes FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.game_campaigns c WHERE c.id=campaign_id AND (public.is_shop_owner(c.shop_id) OR public.is_platform_admin())));
CREATE POLICY spins_read ON public.game_spins FOR SELECT TO authenticated USING(customer_id=(SELECT auth.uid()) OR public.is_shop_owner(shop_id) OR public.is_platform_admin());
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE ON public.game_campaigns FOR EACH ROW EXECUTE FUNCTION public.record_audit_event();
CREATE TRIGGER audit_changes AFTER INSERT OR UPDATE ON public.game_spins FOR EACH ROW EXECUTE FUNCTION public.record_audit_event();

CREATE FUNCTION public.save_wheel(p_shop_id UUID,p_id UUID,p_config JSONB,p_prizes JSONB) RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result UUID:=coalesce(p_id,gen_random_uuid()); segment JSONB; idx INTEGER:=0; state TEXT; total INTEGER; branch UUID;
BEGIN
 PERFORM public.require_shop_feature(p_shop_id,'mini_games');
 PERFORM pg_catalog.pg_advisory_xact_lock(hashtextextended(p_shop_id::text,15));
 IF p_config IS NULL OR jsonb_typeof(p_config)<>'object' OR jsonb_typeof(p_prizes)<>'array' OR jsonb_array_length(p_prizes) NOT BETWEEN 2 AND 24 THEN RAISE EXCEPTION 'Configure 2–24 prize segments'; END IF;
 SELECT sum((value->>'weight')::integer) INTO total FROM jsonb_array_elements(p_prizes);
 IF total IS DISTINCT FROM 10000 THEN RAISE EXCEPTION 'Prize probabilities must total exactly 100%%'; END IF;
 state:=p_config->>'status';
 IF state IS NULL OR state NOT IN ('draft','active') THEN RAISE EXCEPTION 'Save a draft or publish the campaign'; END IF;
 branch:=nullif(p_config->>'branch_id','')::uuid;
 IF branch IS NOT NULL AND NOT coalesce(public.branch_is_licensed(p_shop_id,branch),false) THEN RAISE EXCEPTION 'Choose an eligible branch'; END IF;
 IF p_id IS NOT NULL THEN
   PERFORM 1 FROM public.game_campaigns WHERE id=p_id AND shop_id=p_shop_id AND status='draft' FOR UPDATE;
   IF NOT FOUND OR EXISTS(SELECT 1 FROM public.game_spins WHERE campaign_id=p_id) THEN RAISE EXCEPTION 'Published campaign terms are preserved. Create a new campaign to change prizes'; END IF;
 END IF;
 INSERT INTO public.game_campaigns(id,shop_id,branch_id,title,color,paper_color,status,starts_at,ends_at,requires_visit,max_spins,spins_per_visit,reward_valid_days)
 VALUES(result,p_shop_id,branch,p_config->>'title',p_config->>'color',p_config->>'paper_color',state,(p_config->>'starts_at')::timestamptz,(p_config->>'ends_at')::timestamptz,(p_config->>'requires_visit')::boolean,(p_config->>'max_spins')::integer,(p_config->>'spins_per_visit')::integer,(p_config->>'reward_valid_days')::integer)
 ON CONFLICT(id) DO UPDATE SET branch_id=excluded.branch_id,title=excluded.title,color=excluded.color,paper_color=excluded.paper_color,status=excluded.status,starts_at=excluded.starts_at,ends_at=excluded.ends_at,requires_visit=excluded.requires_visit,max_spins=excluded.max_spins,spins_per_visit=excluded.spins_per_visit,reward_valid_days=excluded.reward_valid_days;
 IF state='active' AND (p_config->>'ends_at')::timestamptz<=now() THEN RAISE EXCEPTION 'A published campaign must end in the future'; END IF;
 DELETE FROM public.game_prizes WHERE campaign_id=result;
 FOR segment IN SELECT value FROM jsonb_array_elements(p_prizes) LOOP
   INSERT INTO public.game_prizes(campaign_id,name,description,kind,stamp_amount,weight,quantity,position)
   VALUES(result,segment->>'name',coalesce(segment->>'description',''),segment->>'kind',coalesce((segment->>'stamp_amount')::integer,1),(segment->>'weight')::integer,(segment->>'quantity')::integer,idx);
   idx:=idx+1;
 END LOOP;
 RETURN result;
END; $$;
CREATE FUNCTION public.set_wheel_state(p_id UUID,p_state TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.game_campaigns;
BEGIN
 SELECT * INTO c FROM public.game_campaigns WHERE id=p_id FOR UPDATE;
 PERFORM public.require_shop_feature(c.shop_id,'mini_games');
 IF p_state IS NULL OR p_state NOT IN ('active','paused','ended') OR c.status IN ('draft','ended') OR (p_state='active' AND c.ends_at<=now()) THEN RAISE EXCEPTION 'This campaign cannot make that status change'; END IF;
 UPDATE public.game_campaigns SET status=p_state WHERE id=p_id;
END; $$;
CREATE FUNCTION public.spin_wheel(p_campaign_id UUID,p_visit_id UUID,p_request_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c public.game_campaigns; prize public.game_prizes; visit public.purchase_transactions;
 caller UUID:=(SELECT auth.uid()); previous public.game_spins; total INTEGER; draw NUMERIC; running INTEGER:=0; result public.game_spins; kind_status TEXT; key UUID;
BEGIN
 IF caller IS NULL OR p_request_id IS NULL THEN RAISE EXCEPTION 'Sign in to spin'; END IF;
 SELECT * INTO c FROM public.game_campaigns WHERE id=p_campaign_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Campaign not found'; END IF;
 SELECT * INTO previous FROM public.game_spins WHERE customer_id=caller AND client_request_id=p_request_id;
 IF FOUND THEN
   IF previous.campaign_id<>p_campaign_id THEN RAISE EXCEPTION 'Request ID is already in use'; END IF;
   RETURN to_jsonb(previous)-'customer_id'-'customer_key'-'claimed_by';
 END IF;
 IF c.status<>'active' OR c.starts_at>now() OR c.ends_at<=now() OR NOT public.shop_has_feature(c.shop_id,'mini_games') THEN RAISE EXCEPTION 'This campaign is not available'; END IF;
 IF EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=c.shop_id AND user_id=caller) THEN RAISE EXCEPTION 'Staff cannot participate in their own business promotion'; END IF;
 IF (SELECT count(*) FROM public.game_spins WHERE campaign_id=c.id AND customer_id=caller)>=c.max_spins THEN RAISE EXCEPTION 'You have used all spins for this campaign'; END IF;
 IF c.requires_visit OR p_visit_id IS NOT NULL THEN
   SELECT * INTO visit FROM public.purchase_transactions WHERE id=p_visit_id AND customer_id=caller AND shop_id=c.shop_id AND (c.branch_id IS NULL OR branch_id=c.branch_id) AND created_at>=c.starts_at AND created_at<c.ends_at;
   IF NOT FOUND THEN RAISE EXCEPTION 'Choose an eligible verified purchase during this campaign'; END IF;
   IF (SELECT count(*) FROM public.game_spins WHERE campaign_id=c.id AND visit_id=p_visit_id)>=c.spins_per_visit THEN RAISE EXCEPTION 'This purchase has used its eligible spins'; END IF;
 END IF;
 IF c.branch_id IS NOT NULL AND NOT coalesce(public.branch_is_licensed(c.shop_id,c.branch_id),false) THEN RAISE EXCEPTION 'This branch promotion is not available'; END IF;
 SELECT sum(weight) INTO total FROM public.game_prizes WHERE campaign_id=c.id AND (quantity IS NULL OR awarded_count<quantity);
 IF coalesce(total,0)=0 THEN RAISE EXCEPTION 'All promotional rewards have been allocated'; END IF;
 -- gen_random_uuid uses PostgreSQL's cryptographically secure random source.
 draw:=(('x'||substr(replace(gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint)::numeric/4294967296*total;
 FOR prize IN SELECT * FROM public.game_prizes WHERE campaign_id=c.id AND (quantity IS NULL OR awarded_count<quantity) ORDER BY position LOOP
   running:=running+prize.weight;
   EXIT WHEN draw<running;
 END LOOP;
 kind_status:=CASE prize.kind WHEN 'none' THEN 'not_won' WHEN 'stamp' THEN 'applied' ELSE 'won' END;
 INSERT INTO public.loyalty_accounts(shop_id,customer_id) VALUES(c.shop_id,caller) ON CONFLICT(shop_id,customer_id) DO NOTHING;
 SELECT analytics_key INTO key FROM public.loyalty_accounts WHERE shop_id=c.shop_id AND customer_id=caller;
 INSERT INTO public.game_spins(campaign_id,shop_id,branch_id,customer_id,customer_key,visit_id,prize_id,client_request_id,outcome,status,expires_at)
 VALUES(c.id,c.shop_id,coalesce(visit.branch_id,c.branch_id),caller,key,visit.id,prize.id,p_request_id,
 jsonb_build_object('name',prize.name,'description',prize.description,'kind',prize.kind,'stamp_amount',prize.stamp_amount,'position',prize.position),kind_status,now()+make_interval(days=>c.reward_valid_days)) RETURNING * INTO result;
 UPDATE public.game_prizes SET awarded_count=awarded_count+1 WHERE id=prize.id;
 IF prize.kind='stamp' THEN UPDATE public.loyalty_accounts SET stamps=stamps+prize.stamp_amount,updated_at=now() WHERE shop_id=c.shop_id AND customer_id=caller; END IF;
 RETURN to_jsonb(result)-'customer_id'-'customer_key'-'claimed_by';
END; $$;
CREATE FUNCTION public.secure_claim_promotion(p_actor UUID,p_spin_id UUID,p_customer TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE spin public.game_spins; person UUID;
BEGIN
 SELECT * INTO spin FROM public.game_spins WHERE id=p_spin_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Promotional reward not found'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=spin.shop_id AND user_id=p_actor AND (role='owner' OR branch_id=spin.branch_id OR spin.branch_id IS NULL)) THEN RAISE EXCEPTION 'You are not authorized for this reward'; END IF;
 SELECT id INTO person FROM public.profiles WHERE id::text=lower(trim(p_customer)) OR customer_code=upper(trim(p_customer)) OR username=lower(ltrim(trim(p_customer),'@'));
 IF person IS NULL OR person IS DISTINCT FROM spin.customer_id OR person=p_actor THEN RAISE EXCEPTION 'Verify the customer who earned this reward'; END IF;
 IF spin.status<>'won' THEN RAISE EXCEPTION 'This reward was already claimed or cannot be claimed'; END IF;
 IF spin.expires_at<=now() THEN RAISE EXCEPTION 'This promotional reward has expired'; END IF;
 -- Earned rewards remain claimable after a campaign pauses or a membership expires.
 UPDATE public.game_spins SET status='claimed',claimed_at=now(),claimed_by=p_actor WHERE id=p_spin_id;
 INSERT INTO public.audit_events(actor_id,entity,record_id,shop_id,operation,after_data) VALUES(p_actor,'promotional_rewards',p_spin_id,spin.shop_id,'CLAIMED',jsonb_build_object('branch_id',spin.branch_id));
END; $$;
REVOKE ALL ON FUNCTION public.save_wheel(UUID,UUID,JSONB,JSONB),public.set_wheel_state(UUID,TEXT),public.spin_wheel(UUID,UUID,UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_wheel(UUID,UUID,JSONB,JSONB),public.set_wheel_state(UUID,TEXT),public.spin_wheel(UUID,UUID,UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.secure_claim_promotion(UUID,UUID,TEXT) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.secure_claim_promotion(UUID,UUID,TEXT) TO service_role;

CREATE FUNCTION public.customer_engagement(p_shop_id UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB; caller UUID:=(SELECT auth.uid());
BEGIN
 IF caller IS NULL THEN RAISE EXCEPTION 'Sign in to view your activity'; END IF;
 SELECT jsonb_build_object(
 'visits',coalesce((SELECT jsonb_agg(to_jsonb(v)) FROM (SELECT t.id,t.shop_id,t.branch_id,t.created_at,t.stamps_awarded,s.name AS business,b.name AS branch,EXISTS(SELECT 1 FROM public.customer_feedback f WHERE f.visit_id=t.id) AS feedback_submitted FROM public.purchase_transactions t JOIN public.shops s ON s.id=t.shop_id JOIN public.branches b ON b.id=t.branch_id WHERE t.customer_id=caller AND (p_shop_id IS NULL OR t.shop_id=p_shop_id) ORDER BY t.created_at DESC,t.id LIMIT 100) v),'[]'::jsonb),
 'campaigns',coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM (SELECT g.*,s.name AS business,b.name AS branch,
 (SELECT count(*) FROM public.game_spins WHERE campaign_id=g.id AND customer_id=caller) AS spins_used,
 (SELECT jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'position',p.position,'weight',p.weight) ORDER BY p.position) FROM public.game_prizes p WHERE p.campaign_id=g.id) AS prizes
 FROM public.game_campaigns g JOIN public.shops s ON s.id=g.shop_id LEFT JOIN public.branches b ON b.id=g.branch_id
 WHERE g.status='active' AND g.starts_at<=now() AND g.ends_at>now() AND public.shop_has_feature(g.shop_id,'mini_games')
 AND NOT EXISTS(SELECT 1 FROM public.shop_staff WHERE shop_id=g.shop_id AND user_id=caller)
 AND ((p_shop_id IS NOT NULL AND g.shop_id=p_shop_id) OR (p_shop_id IS NULL AND EXISTS(SELECT 1 FROM public.loyalty_accounts l WHERE l.shop_id=g.shop_id AND l.customer_id=caller))) ORDER BY g.ends_at LIMIT 50) c),'[]'::jsonb),
 'rewards',coalesce((SELECT jsonb_agg(to_jsonb(x)-'customer_id'-'customer_key'-'claimed_by') FROM (SELECT g.*,s.name AS business FROM public.game_spins g JOIN public.shops s ON s.id=g.shop_id WHERE g.customer_id=caller AND (p_shop_id IS NULL OR g.shop_id=p_shop_id) ORDER BY g.created_at DESC LIMIT 100) x),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END; $$;
REVOKE ALL ON FUNCTION public.customer_engagement(UUID) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.customer_engagement(UUID) TO authenticated;

-- Scrub identity snapshots as well as cascading profiles; retain legitimate business records.
CREATE OR REPLACE FUNCTION public.guard_auth_account_deletion() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(773001);
 IF EXISTS(SELECT 1 FROM public.platform_admins WHERE user_id=OLD.id) AND (SELECT count(*) FROM public.platform_admins)<=1 THEN RAISE EXCEPTION 'Assign another developer admin before deleting the last admin'; END IF;
 IF EXISTS(SELECT 1 FROM public.shop_staff s WHERE s.user_id=OLD.id AND s.role='owner' AND NOT EXISTS(SELECT 1 FROM public.shop_staff o WHERE o.shop_id=s.shop_id AND o.role='owner' AND o.user_id<>OLD.id)) THEN RAISE EXCEPTION 'Transfer business ownership before deleting this account'; END IF;
 PERFORM set_config('app.deleting_user',OLD.id::text,true);
 UPDATE public.customer_feedback SET body=NULL WHERE customer_id=OLD.id;
 UPDATE public.audit_events SET before_data=NULL,after_data=jsonb_build_object('anonymized',true)
 WHERE coalesce(before_data::text,'') LIKE '%'||OLD.id::text||'%' OR coalesce(after_data::text,'') LIKE '%'||OLD.id::text||'%';
 UPDATE public.audit_events SET actor_id=NULL WHERE actor_id=OLD.id;
 UPDATE public.audit_events SET record_id=NULL,before_data=NULL,after_data=jsonb_build_object('anonymized',true) WHERE entity IN ('profiles','auth_users') AND record_id=OLD.id;
 RETURN OLD;
END; $$;
COMMIT;
