BEGIN;
CREATE FUNCTION public.analytics_period(p_shop UUID,p_start DATE,p_end DATE,p_branch UUID,p_frequent INTEGER,p_inactive INTEGER) RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
WITH firsts AS (
 SELECT DISTINCT ON(customer_key) customer_key,created_at AS first_visit,id AS first_id FROM public.purchase_transactions WHERE shop_id=p_shop AND customer_key IS NOT NULL ORDER BY customer_key,created_at,id
), visits AS (
 SELECT t.*,f.first_visit,f.first_id FROM public.purchase_transactions t LEFT JOIN firsts f USING(customer_key)
 WHERE t.shop_id=p_shop AND (p_branch IS NULL OR t.branch_id=p_branch)
 AND t.created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND t.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'
), customers AS (
 SELECT customer_key,count(*) AS visits,min(first_visit) AS first_visit,max(created_at) AS last_visit FROM visits WHERE customer_key IS NOT NULL GROUP BY customer_key
), gaps AS (
 SELECT extract(epoch FROM (created_at-lag(created_at) OVER(PARTITION BY customer_key ORDER BY created_at,id)))/86400 AS days FROM visits WHERE customer_key IS NOT NULL
), last_visits AS (
 SELECT customer_key,max(created_at) AS last_visit,count(*) AS visits FROM public.purchase_transactions
 WHERE shop_id=p_shop AND customer_key IS NOT NULL AND (p_branch IS NULL OR branch_id=p_branch) AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila' GROUP BY customer_key
), progress AS (
 SELECT t.campaign_id,t.customer_key,t.created_at,r.required_stamps,
 sum(t.stamps_awarded) OVER(PARTITION BY t.campaign_id,t.customer_key ORDER BY t.created_at,t.id) AS stamps
 FROM public.purchase_transactions t JOIN public.rewards r ON r.id=t.campaign_id
 WHERE t.shop_id=p_shop AND t.customer_key IS NOT NULL AND (p_branch IS NULL OR t.branch_id=p_branch) AND t.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'
), completions AS (
 SELECT campaign_id,customer_key,min(created_at) AS completed_at FROM progress WHERE stamps>=required_stamps GROUP BY campaign_id,customer_key
)
SELECT jsonb_build_object(
 'active_customers',(SELECT count(*) FROM customers),
 'new_customers',(SELECT count(*) FROM customers WHERE first_visit>=p_start::timestamp AT TIME ZONE 'Asia/Manila'),
 'returning_customers',(SELECT count(*) FROM customers WHERE first_visit<p_start::timestamp AT TIME ZONE 'Asia/Manila'),
 'verified_visits',(SELECT count(*) FROM visits),
 'purchase_stamps',(SELECT coalesce(sum(stamps_awarded),0) FROM visits),
 'stamps_issued',(SELECT coalesce(sum(stamps_awarded),0) FROM visits)+(SELECT coalesce(sum((outcome->>'stamp_amount')::integer),0) FROM public.game_spins WHERE shop_id=p_shop AND status='applied' AND outcome->>'kind'='stamp' AND (p_branch IS NULL OR branch_id=p_branch) AND created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'),
 'unattributed_visits',(SELECT count(*) FROM visits WHERE customer_key IS NULL),
 'repeat_customers',(SELECT count(*) FROM customers WHERE visits>=2),
 'repeat_rate',(SELECT round(100.0*count(*) FILTER(WHERE visits>=2)/nullif(count(*),0),2) FROM customers),
 'average_visits',(SELECT round(avg(visits),2) FROM customers),
 'average_gap_days',(SELECT round(avg(days),2) FROM gaps WHERE days IS NOT NULL),
 'frequent_customers',(SELECT count(*) FROM customers WHERE visits>=p_frequent),
 'feedback_count',(SELECT count(*) FROM public.customer_feedback WHERE shop_id=p_shop AND (p_branch IS NULL OR branch_id=p_branch) AND created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'),
 'feedback_average',(SELECT round(avg(rating),2) FROM public.customer_feedback WHERE shop_id=p_shop AND (p_branch IS NULL OR branch_id=p_branch) AND created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'),
 'game_spins',(SELECT count(*) FROM public.game_spins WHERE shop_id=p_shop AND (p_branch IS NULL OR branch_id=p_branch) AND created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'),
 'promotions_issued',(SELECT count(*) FROM public.game_spins WHERE shop_id=p_shop AND status<>'not_won' AND (p_branch IS NULL OR branch_id=p_branch) AND created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'),
 'promotions_claimed',(SELECT count(*) FROM public.game_spins WHERE shop_id=p_shop AND (status='applied' OR (status='claimed' AND claimed_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila')) AND (p_branch IS NULL OR branch_id=p_branch) AND created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'),
 'series',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.date),'[]'::jsonb) FROM (
 SELECT d::date AS date,count(v.id) AS visits,count(v.id) FILTER(WHERE v.id=v.first_id) AS first_visits,count(v.id) FILTER(WHERE v.first_id IS NOT NULL AND v.id<>v.first_id) AS returning_visits
 FROM generate_series(p_start::timestamp,p_end::timestamp,interval '1 day') d LEFT JOIN visits v ON (v.created_at AT TIME ZONE 'Asia/Manila')::date=d::date GROUP BY d) x),
 'frequency',(SELECT jsonb_agg(jsonb_build_object('visits',label,'customers',total) ORDER BY position) FROM (
 SELECT bins.position,bins.label,count(c.customer_key) AS total FROM (VALUES(1,'1',1,1),(2,'2–3',2,3),(3,'4–7',4,7),(4,'8+',8,2147483647)) bins(position,label,lo,hi) LEFT JOIN customers c ON c.visits BETWEEN bins.lo AND bins.hi GROUP BY bins.position,bins.label) x),
 'inactivity',(SELECT jsonb_agg(jsonb_build_object('days',d,'customers',(SELECT count(*) FROM last_visits WHERE (p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'-last_visit>=make_interval(days=>d)))) FROM unnest(ARRAY[7,14,30,60]) d),
 'inactive_customers',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (SELECT left(customer_key::text,8) AS customer,last_visit,visits FROM last_visits WHERE (p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'-last_visit>=make_interval(days=>p_inactive) ORDER BY last_visit LIMIT 100) x),
 'campaigns',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) FROM (
 SELECT r.id,r.title,r.is_active,r.required_stamps,
 (SELECT count(DISTINCT customer_key) FROM visits WHERE campaign_id=r.id) AS participants,
 (SELECT coalesce(sum(stamps_awarded),0) FROM visits WHERE campaign_id=r.id) AS stamps,
 (SELECT count(*) FROM completions WHERE campaign_id=r.id AND completed_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila') AS goals_reached,
 (SELECT round(100.0*count(*)/nullif((SELECT count(DISTINCT customer_key) FROM visits WHERE campaign_id=r.id),0),2) FROM completions WHERE campaign_id=r.id AND completed_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila') AS completion_rate,
 (SELECT count(*) FROM public.reward_redemptions WHERE shop_id=p_shop AND reward_id=r.id AND created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila') AS recorded_redemptions
 FROM public.rewards r WHERE r.shop_id=p_shop AND r.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila' ORDER BY r.created_at,r.id) x)
);
$$;
REVOKE ALL ON FUNCTION public.analytics_period(UUID,DATE,DATE,UUID,INTEGER,INTEGER) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.merchant_analytics(p_shop_id UUID,p_start DATE,p_end DATE,p_branch_id UUID DEFAULT NULL,p_frequent INTEGER DEFAULT 4,p_inactive INTEGER DEFAULT 30) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE current_period JSONB; previous_period JSONB; previous_start DATE; previous_end DATE; lifetime BIGINT; branch_rows JSONB; game_rows JSONB; removed TEXT[]:=ARRAY[]::text[];
BEGIN
 PERFORM public.require_report_feature(p_shop_id,'analytics_basic');
 IF p_start IS NULL OR p_end IS NULL OR p_end<p_start OR p_end-p_start>366 OR p_end>(now() AT TIME ZONE 'Asia/Manila')::date OR p_frequent IS NULL OR p_frequent NOT BETWEEN 2 AND 100 OR p_inactive IS NULL OR p_inactive NOT BETWEEN 1 AND 365 THEN RAISE EXCEPTION 'Choose a reporting period of at most 367 days ending today or earlier'; END IF;
 IF p_branch_id IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.branches WHERE id=p_branch_id AND shop_id=p_shop_id) THEN RAISE EXCEPTION 'Branch not found'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.branches WHERE id=p_branch_id AND is_primary) AND NOT public.shop_has_feature(p_shop_id,'analytics_branches',false) THEN RAISE EXCEPTION 'Branch analytics requires Digi Gold'; END IF;
 END IF;
 previous_end:=p_start-1;
 previous_start:=CASE WHEN extract(day FROM p_start)=1 AND p_end<(p_start+interval '1 month')::date THEN (p_start-interval '1 month')::date ELSE p_start-(p_end-p_start+1) END;
 IF extract(day FROM p_start)=1 AND p_end<(p_start+interval '1 month'-interval '1 day')::date THEN previous_end:=least(p_start-1,previous_start+(p_end-p_start)); END IF;
 current_period:=public.analytics_period(p_shop_id,p_start,p_end,p_branch_id,p_frequent,p_inactive);
 previous_period:=public.analytics_period(p_shop_id,previous_start,previous_end,p_branch_id,p_frequent,p_inactive);
 SELECT count(*) INTO lifetime FROM (SELECT analytics_key FROM public.loyalty_accounts WHERE shop_id=p_shop_id UNION SELECT customer_key FROM public.purchase_transactions WHERE shop_id=p_shop_id AND customer_key IS NOT NULL) registered;
 IF NOT public.shop_has_feature(p_shop_id,'analytics_frequency',false) THEN removed:=removed||ARRAY['average_visits','average_gap_days','frequent_customers','frequency']; END IF;
 IF NOT public.shop_has_feature(p_shop_id,'analytics_campaigns',false) THEN removed:=removed||ARRAY['campaigns']; END IF;
 IF NOT public.shop_has_feature(p_shop_id,'analytics_inactivity',false) THEN removed:=removed||ARRAY['inactivity','inactive_customers']; END IF;
 IF NOT public.shop_has_feature(p_shop_id,'mini_games',false) THEN removed:=removed||ARRAY['game_spins','promotions_issued','promotions_claimed']; END IF;
 IF public.shop_has_feature(p_shop_id,'analytics_branches',false) THEN
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,'branch',b.name,'metrics',public.analytics_period(p_shop_id,p_start,p_end,b.id,p_frequent,p_inactive)-ARRAY['series','campaigns','inactivity','inactive_customers','frequency'])),'[]'::jsonb) INTO branch_rows FROM public.branches b WHERE b.shop_id=p_shop_id;
 END IF;
 IF public.shop_has_feature(p_shop_id,'mini_games',false) THEN
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO game_rows FROM (
    SELECT g.id,g.title,g.status,count(s.id) AS spins,count(DISTINCT s.customer_key) AS customers,count(s.id) FILTER(WHERE s.status<>'not_won') AS rewards_issued,
    count(s.id) FILTER(WHERE s.status IN ('applied','claimed')) AS rewards_claimed FROM public.game_campaigns g LEFT JOIN public.game_spins s ON s.campaign_id=g.id AND (p_branch_id IS NULL OR s.branch_id=p_branch_id)
    AND s.created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND s.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'
    WHERE g.shop_id=p_shop_id GROUP BY g.id ORDER BY g.created_at) x;
 END IF;
 RETURN jsonb_build_object('start',p_start,'end',p_end,'previous_start',previous_start,'previous_end',previous_end,'timezone','Asia/Manila','generated_at',now(),
 'lifetime_customers',lifetime,'current',current_period-removed,'previous',previous_period-removed,'branches',branch_rows,'games',game_rows,'frequent_threshold',p_frequent,'inactive_threshold',p_inactive);
END; $$;
REVOKE ALL ON FUNCTION public.merchant_analytics(UUID,DATE,DATE,UUID,INTEGER,INTEGER) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merchant_analytics(UUID,DATE,DATE,UUID,INTEGER,INTEGER) TO authenticated;

CREATE FUNCTION public.merchant_export(p_shop_id UUID,p_start DATE,p_end DATE,p_report TEXT,p_branch_id UUID DEFAULT NULL,p_frequent INTEGER DEFAULT 4,p_inactive INTEGER DEFAULT 30) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE report JSONB; rows JSONB; item JSONB; total INTEGER;
BEGIN
 PERFORM public.require_report_feature(p_shop_id,'csv_reports');
 report:=public.merchant_analytics(p_shop_id,p_start,p_end,p_branch_id,p_frequent,p_inactive);
 CASE p_report
 WHEN 'monthly' THEN rows:=jsonb_build_array(((report->'current')-ARRAY['series','frequency','inactivity','inactive_customers','campaigns'])||jsonb_build_object('lifetime_customers',report->'lifetime_customers'));
 WHEN 'new_returning' THEN SELECT coalesce(jsonb_agg(value||jsonb_build_object('period_new_customers',report#>'{current,new_customers}','period_returning_customers',report#>'{current,returning_customers}')),'[]'::jsonb) INTO rows FROM jsonb_array_elements(report->'current'->'series');
 WHEN 'repeat' THEN rows:=jsonb_build_array(jsonb_build_object('active_customers',report#>'{current,active_customers}','repeat_customers',report#>'{current,repeat_customers}','repeat_rate',report#>'{current,repeat_rate}'));
 WHEN 'frequency' THEN PERFORM public.require_report_feature(p_shop_id,'analytics_frequency');SELECT jsonb_agg(value||jsonb_build_object('average_visits',report#>'{current,average_visits}','average_gap_days',report#>'{current,average_gap_days}','frequent_customers',report#>'{current,frequent_customers}')) INTO rows FROM jsonb_array_elements(report->'current'->'frequency');
 WHEN 'campaigns' THEN PERFORM public.require_report_feature(p_shop_id,'analytics_campaigns');rows:=report->'current'->'campaigns';
 WHEN 'inactivity' THEN
   PERFORM public.require_report_feature(p_shop_id,'analytics_inactivity');
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO rows FROM (
   SELECT left(customer_key::text,8) AS customer,max(created_at) AS last_visit,count(*) AS visits FROM public.purchase_transactions
   WHERE shop_id=p_shop_id AND customer_key IS NOT NULL AND (p_branch_id IS NULL OR branch_id=p_branch_id) AND created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'
   GROUP BY customer_key HAVING (p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'-max(created_at)>=make_interval(days=>p_inactive) ORDER BY max(created_at) LIMIT 10001) x;
 WHEN 'branches' THEN
   PERFORM public.require_report_feature(p_shop_id,'analytics_branches');
   SELECT coalesce(jsonb_agg((value->'metrics')||jsonb_build_object('branch',value->'branch')),'[]'::jsonb) INTO rows FROM jsonb_array_elements(report->'branches');
 WHEN 'games' THEN PERFORM public.require_report_feature(p_shop_id,'mini_games');rows:=report->'games';
 WHEN 'feedback' THEN
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO rows FROM (
   SELECT f.id,b.name AS branch,f.rating,f.created_at,f.reviewed_at FROM public.customer_feedback f JOIN public.branches b ON b.id=f.branch_id WHERE f.shop_id=p_shop_id AND (p_branch_id IS NULL OR f.branch_id=p_branch_id)
   AND f.created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND f.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila' ORDER BY f.created_at LIMIT 10001) x;
 WHEN 'visits' THEN
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO rows FROM (
   SELECT t.id AS transaction,b.name AS branch,left(t.customer_key::text,8) AS customer,t.receipt_reference,t.stamps_awarded,t.created_at,t.status,r.title AS campaign
   FROM public.purchase_transactions t JOIN public.branches b ON b.id=t.branch_id LEFT JOIN public.rewards r ON r.id=t.campaign_id WHERE t.shop_id=p_shop_id AND (p_branch_id IS NULL OR t.branch_id=p_branch_id)
   AND t.created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND t.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila' ORDER BY t.created_at LIMIT 10001) x;
 WHEN 'stamps' THEN
   SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO rows FROM (
   SELECT * FROM (
   SELECT t.id AS activity,'verified_purchase'::text AS source,b.name AS branch,left(t.customer_key::text,8) AS customer,t.stamps_awarded AS stamps,t.created_at,r.title AS campaign
   FROM public.purchase_transactions t JOIN public.branches b ON b.id=t.branch_id LEFT JOIN public.rewards r ON r.id=t.campaign_id WHERE t.shop_id=p_shop_id AND (p_branch_id IS NULL OR t.branch_id=p_branch_id)
   AND t.created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND t.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila'
   UNION ALL
   SELECT s.id,'promotional_stamp',coalesce(b.name,'Business-wide promotion'),left(s.customer_key::text,8),(s.outcome->>'stamp_amount')::integer,s.created_at,g.title FROM public.game_spins s JOIN public.game_campaigns g ON g.id=s.campaign_id LEFT JOIN public.branches b ON b.id=s.branch_id
   WHERE s.shop_id=p_shop_id AND s.status='applied' AND s.outcome->>'kind'='stamp' AND (p_branch_id IS NULL OR s.branch_id=p_branch_id)
   AND s.created_at>=p_start::timestamp AT TIME ZONE 'Asia/Manila' AND s.created_at<(p_end+1)::timestamp AT TIME ZONE 'Asia/Manila') activity ORDER BY created_at LIMIT 10001) x;
 ELSE RAISE EXCEPTION 'Choose an available report'; END CASE;
 total:=jsonb_array_length(rows);
 IF total>10000 THEN RAISE EXCEPTION 'This export exceeds 10,000 rows. Select a shorter date range'; END IF;
 SELECT coalesce(jsonb_agg(value||jsonb_build_object('report_start',p_start,'report_end',p_end,'timezone','Asia/Manila','generated_at',report->'generated_at','frequent_threshold',p_frequent,'inactive_threshold',p_inactive)),'[]'::jsonb) INTO rows FROM jsonb_array_elements(rows);
 RETURN jsonb_build_object('rows',rows,'generated_at',report->'generated_at','start',p_start,'end',p_end,'report',p_report,'timezone','Asia/Manila');
END; $$;
REVOKE ALL ON FUNCTION public.merchant_export(UUID,DATE,DATE,TEXT,UUID,INTEGER,INTEGER) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.merchant_export(UUID,DATE,DATE,TEXT,UUID,INTEGER,INTEGER) TO authenticated;
COMMIT;
