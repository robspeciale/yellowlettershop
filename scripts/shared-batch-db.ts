import {randomUUID} from 'node:crypto'
import {reviewedFixtures} from '@/lib/orders/shared-batch-plans'
import {sqlJson} from '@/lib/orders/shared-batch-service'
import {BatchPsql} from './shared-batch-psql'

export async function seed(db:BatchPsql) {
  if(process.env.NODE_ENV!=='test') throw Error('Disposable fixtures only')
  const [a,b,outsider]=[randomUUID(),randomUUID(),randomUUID()]
  const {orders,plans}=reviewedFixtures()
  await db.query(`
    insert into auth.users(id) values ('${a}'),('${b}'),('${outsider}');
    insert into public.user_profiles(user_id,role) values ('${a}','admin'),('${b}','super_admin'),('${outsider}','user')
      on conflict(user_id) do update set role=excluded.role;
    insert into yls_batch.staff values ('${a}','Reviewer 1',true),('${b}','Reviewer 2',true);
    insert into public.vendors(name,vendor_type,contact_info) values('SIM',array['print'],'{}');
    create temp table examples as select *,now()+interval '1 day' as cutoff from
      jsonb_to_recordset(${sqlJson(orders)}) f(id uuid,buyer uuid,attempt uuid,label text,quantity int,cents int,service text);
    insert into auth.users(id) select buyer from examples;
    insert into public.orders(id,created_by,record_count,mail_class,postage_type,status,payment_status,
      stripe_payment_intent_id,total_cost,amount_authorized,amount_captured,metadata,
      proof_approved_by,proof_approved_at,captured_at,proof_urls)
    select id,buyer,quantity,service,'indicia','processing','captured','pi_'||id,cents/100.0,cents/100.0,cents/100.0,
      jsonb_build_object('attempt_id',attempt,'charge_id','ch_'||id,'capture_before',cutoff,
        'pricing_inputs',jsonb_build_object('quoteRevision',repeat('b',64)),
        'order_state',jsonb_build_object('payment',jsonb_build_object('paymentIntentId','pi_'||id,
          'quoteRevision',repeat('b',64),'livemode',false)),'proof_sha256',repeat('a',64)),
      buyer,now()-interval '4 minutes',now()-interval '3 minutes',
      jsonb_build_array(buyer::text||'/proofs/order-'||id::text||'-'||repeat('a',64)||'.pdf')
    from examples;
    insert into public.checkout_attempts(id,draft_id,owner_id,order_id,intent_id,charge_id,quote_revision,
      amount_cents,capture_before,decision,decided_at)
    select attempt,gen_random_uuid(),buyer,id,'pi_'||id,'ch_'||id,repeat('b',64),cents,cutoff,'capture',
      now()-interval '5 minutes' from examples;
    insert into yls_batch.order_assignments(order_id,owner_id,label,production_key,final_count,evidence,validated_at,release_by)
      select o.id,o.created_by,f.label,yls_batch.production_key(o),o.record_count,
        '{"mapping":true,"qualified":true,"compatible":true,"exclusionsClear":true,"proof":true,"paymentClear":true,"supplierClear":true}',
        now()-interval '1 minute',now()+interval '2 hours' from public.orders o join examples f using(id);
    insert into yls_batch.batch_plans(id,snapshot,choice,runs,versions,contribution_cents,label)
      select id,snapshot,choice,runs,yls_batch.versions(
        (select jsonb_agg(g) from jsonb_to_recordset(${sqlJson(plans)}) sibling(snapshot text,runs jsonb)
         cross join lateral jsonb_array_elements(sibling.runs) g where sibling.snapshot=f.snapshot)
      ),cents,label from
        jsonb_to_recordset(${sqlJson(plans)}) f(id uuid,snapshot text,choice text,runs jsonb,cents int,label text)
  `)
  return {a,b,outsider,orders,plans}
}
