// Run explicitly with PostgreSQL 17 installed. No configured service or provider.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { checkoutSchema } from './checkout-standalone.mjs'
import { withDisposablePostgres } from './disposable-postgres.mjs'

const run = async ()=>{
  // This helper creates a cluster with a random bootstrap identity. Keep that
  // identity throughout bootstrap instead of switching to the Docker role.
  const ddl = (await checkoutSchema()).replace('set role postgres;', 'reset role;')
  const checks = await readFile(new URL('../../supabase/tests/checkout_pin.sql', import.meta.url), 'utf8')
  const cases = []
  await withDisposablePostgres(ddl, async ({ sql, connect, restart }) => {
    await sql(checks)
    async function waitForWorker(condition) {
      const until = Date.now() + 10000
      while (Date.now() < until) {
        if (await sql(`select count(*) from pg_stat_activity where ${condition}`) === '1') return
        await delay(25)
      }
      assert.fail('The two independent sessions did not reach the expected lock')
    }

    async function overlap(first, second, rollback = false) {
      const holder = connect('checkout_first')
      let failure
      const done = holder.result.catch(error => { failure = error })
      let contender
      try {
        holder.input.write(`begin; set local role service_role; ${first};\n`)
        await waitForWorker("application_name='checkout_first' and state='idle in transaction'")
        contender = sql('set role service_role; ' + second, 'checkout_second').catch(error => { failure = error })
        await waitForWorker(`application_name='checkout_second' and wait_event_type='Lock'
          and (select pid from pg_stat_activity where application_name='checkout_first')=any(pg_blocking_pids(pid))`)
      } finally {
        holder.input.end(rollback ? 'rollback;\n' : 'commit;\n')
        await done
        if (contender) await contender
      }
      if (failure) throw failure
    }

    function blocked(command, expected) {
      return `do $$ declare fk text; begin
        ${command};
        raise exception 'Both actions committed';
      exception when foreign_key_violation then
        get stacked diagnostics fk = constraint_name;
        if fk <> '${expected}' then raise; end if;
      end $$`
    }

    async function race(operation, reserveFirst, rollback = false) {
      const owner = randomUUID(), draft = randomUUID(), preview = randomUUID()
      const revision = new Date(Date.now() - 600000).toISOString()
      const issued = new Date(Date.now() - 300000).toISOString()
      const approval = new Date(Date.now() - 180000).toISOString()
      const expiry = new Date(Date.parse(issued) + 1800000).toISOString()
      const attempt = randomUUID()
      await sql(`begin;
        insert into auth.users(id) values('${owner}');
        insert into public.order_drafts(id,user_id,updated_at,order_state)
          values('${draft}','${owner}','${revision}','{"step":5}');
        set local role service_role;
        insert into public.checkout_reviews(draft_id,owner_id,draft_revision,preview_id,draft_hash,pdf_hash,
            quote_revision,amount_cents,page_count,issued_at,expires_at)
          values('${draft}','${owner}','${revision}','${preview}',repeat('a',64),repeat('b',64),repeat('c',64),
            1250,2,'${issued}','${expiry}');
        update public.checkout_reviews set approval_id=gen_random_uuid(),approved_at='${approval}' where draft_id='${draft}';
        commit`)
      const reserve = `insert into public.checkout_attempts(id,draft_id,owner_id,quote_revision,amount_cents,
          review_draft_revision,review_preview_id,review_approved_at,review_expires_at,review_pdf_hash)
        values('${attempt}','${draft}','${owner}',repeat('c',64),1250,'${revision}','${preview}',
          '${approval}','${expiry}',repeat('b',64)) on conflict(draft_id) do nothing`
      const edit = `update public.order_drafts set updated_at=clock_timestamp(),order_state='{"step":3}'
        where id='${draft}' and user_id='${owner}' and updated_at='${revision}' and status='active'`
      const replace = `update public.checkout_reviews set preview_id=gen_random_uuid(),approval_id=null,approved_at=null,
        issued_at=issued_at+interval '1 second',expires_at=expires_at+interval '1 second'
        where draft_id='${draft}' and owner_id='${owner}'`
      if (operation === 'close') {
        const order = randomUUID()
        const pending = `select json_build_array(
          (select count(*) from public.checkout_attempts where draft_id='${draft}'),
          (select pending_draft_id='${draft}' and order_id='${order}' and closed_draft_revision is null
            from public.checkout_attempts where id='${attempt}'),
          (select order_state->>'step' from public.order_drafts where id='${draft}'),
          (select status from public.order_drafts where id='${draft}'),
          (select preview_id='${preview}' and approval_id is not null from public.checkout_reviews where draft_id='${draft}'))`
        await sql(`set role service_role; ${reserve};
          update public.checkout_attempts set order_id='${order}' where id='${attempt}'`)
        // A suspended save and a replacement review resume after attachment.
        await sql('set role service_role; ' + blocked(edit, 'checkout_pending_draft'))
        await sql('set role service_role; ' + blocked(replace, 'checkout_pending_sample'))
        assert.deepEqual(JSON.parse(await sql(pending)), [1, true, '5', 'active', true])
        const close = `update public.order_drafts set status='submitted'
          where id='${draft}' and user_id='${owner}' and updated_at='${revision}' and status='active'`
        await overlap(close, rollback ? blocked(edit, 'checkout_pending_draft') : edit, rollback)
        const wanted = [1, true, '5', rollback ? 'active' : 'submitted', true]
        assert.deepEqual(JSON.parse(await sql(pending)), wanted)
        cases.push({ read:pending, wanted })
        console.log('PASS delayed writes during order attachment and ' + (rollback ? 'interrupted' : 'unacknowledged') + ' close')
        return
      }
      const competing = operation === 'draft' ? edit : replace
      const first = reserveFirst ? reserve : competing
      const second = reserveFirst ? competing : reserve
      const repeated = reserve.replace(attempt, randomUUID())
      if (operation === 'retry') await overlap(reserve, repeated)
      else await overlap(first, rollback ? second : blocked(second, 'checkout_pending_' + operation), rollback)
      const reserved = operation === 'retry' || (reserveFirst !== rollback)
      if (reserved) await sql('set role service_role; ' + repeated)
      const read = `select json_build_array(
        (select count(*) from public.checkout_attempts where draft_id='${draft}'),
        (select count(*) from public.checkout_attempts where draft_id='${draft}' and id='${attempt}'
          and pending_draft_id='${draft}' and review_preview_id='${preview}'),
        (select order_state->>'step' from public.order_drafts where id='${draft}'),
        (select preview_id='${preview}' and approval_id is not null from public.checkout_reviews where draft_id='${draft}'))`
      const wanted = [Number(reserved), Number(reserved), !reserved && operation === 'draft' ? '3' : '5',
        reserved || operation !== 'sample']
      assert.deepEqual(JSON.parse(await sql(read)), wanted)
      cases.push({ read, wanted })
      console.log('PASS verified lock, ' + operation + ', first ' + (reserveFirst ? 'reservation' : 'change') +
        (rollback ? ' rolled back' : ' committed'))
    }
    for (const operation of ['draft', 'sample']) {
      for (const reserveFirst of [false, true]) {
        await race(operation, reserveFirst)
        await race(operation, reserveFirst, true)
      }
    }
    await race('retry', true)
    await race('close', true)
    await race('close', true, true)
    await restart()
    for (const { read, wanted } of cases) assert.deepEqual(JSON.parse(await sql(read)), wanted)
    console.log('PASS checked ' + cases.length + ' independent interactions after database restart')
  })
}

await run()
