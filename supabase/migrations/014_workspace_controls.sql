BEGIN;
CREATE FUNCTION public.list_branch_staff(p_shop_id UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result JSONB;
BEGIN
 IF NOT public.is_shop_owner(p_shop_id) THEN RAISE EXCEPTION 'Business owner access required'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'username',p.username,'full_name',p.full_name,'role',s.role,'branch_id',s.branch_id) ORDER BY p.username),'[]'::jsonb)
 INTO result FROM public.shop_staff s JOIN public.profiles p ON p.id=s.user_id WHERE s.shop_id=p_shop_id;
 RETURN result;
END; $$;
CREATE FUNCTION public.admin_end_subscription(p_shop_id UUID,p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.require_platform_admin();
 PERFORM pg_catalog.pg_advisory_xact_lock(hashtextextended(p_shop_id::text,10));
 IF length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Enter an audit reason'; END IF;
 PERFORM set_config('app.audit_reason',p_reason,true);
 UPDATE public.merchant_subscriptions SET status='cancelled' WHERE shop_id=p_shop_id AND status='active';
 IF NOT FOUND THEN RAISE EXCEPTION 'No current membership found'; END IF;
END; $$;
REVOKE ALL ON FUNCTION public.list_branch_staff(UUID),public.admin_end_subscription(UUID,TEXT) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_branch_staff(UUID),public.admin_end_subscription(UUID,TEXT) TO authenticated;

-- Cascading FK changes happen after the Auth deletion guard. Do not recreate
-- identity-bearing audit snapshots while anonymizing those dependent rows.
CREATE OR REPLACE FUNCTION public.record_audit_event() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old_row JSONB; new_row JSONB; row_data JSONB; actor UUID:=(SELECT auth.uid()); deleting TEXT:=nullif(current_setting('app.deleting_user',true),''); record UUID;
BEGIN
 IF TG_OP<>'INSERT' THEN old_row:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN new_row:=to_jsonb(NEW); END IF;
 row_data:=coalesce(new_row,old_row);
 record:=coalesce(row_data->>'id',row_data->>'user_id',row_data->>'shop_id')::uuid;
 IF deleting IS NOT NULL THEN
   IF actor::text=deleting THEN actor:=NULL; END IF;
   IF coalesce(old_row::text,'') LIKE '%'||deleting||'%' OR coalesce(new_row::text,'') LIKE '%'||deleting||'%' THEN old_row:=NULL;new_row:=jsonb_build_object('anonymized',true); END IF;
   IF TG_TABLE_NAME='profiles' AND record::text=deleting THEN record:=NULL; END IF;
 END IF;
 INSERT INTO public.audit_events(actor_id,entity,record_id,shop_id,operation,before_data,after_data,reason)
 VALUES(actor,TG_TABLE_NAME,record,CASE WHEN TG_TABLE_NAME='shops' THEN (row_data->>'id')::uuid ELSE (row_data->>'shop_id')::uuid END,TG_OP,old_row,new_row,nullif(current_setting('app.audit_reason',true),''));
 RETURN coalesce(NEW,OLD);
END; $$;
COMMIT;
