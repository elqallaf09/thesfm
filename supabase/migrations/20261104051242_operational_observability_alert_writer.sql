-- Evaluate authoritative run records independently from HTTP telemetry. The
-- caller supplies the environment of this database's scheduled workloads.
create or replace function sfm_private.refresh_operational_alerts(p_environment text)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  observed_at timestamptz;
  rule record;
begin
  if p_environment is null or p_environment not in ('production', 'preview', 'development') then
    raise exception 'Invalid observability environment';
  end if;
  perform pg_advisory_xact_lock(hashtext('sfm.operational_alerts'), hashtext(p_environment));
  observed_at := clock_timestamp();

  for rule in
    with scans as (
      -- A cycle normally spans several invocations. Only sustained
      -- non-completion warrants an alert. Running rows are not outcomes.
      select status from public.trader_scan_runs
      where market = 'US' and status in ('partial','completed','failed')
        and completed_at between observed_at - interval '24 hours' and observed_at
      order by completed_at desc, id desc limit 6
    ), metrics (key, label, route, value, threshold, samples, minimum) as (
      select 'repeated_scanner_unfinished_runs', 'US scans without cycle completion (last 6)',
        '/api/trader/scanner/run', count(*) filter (where status <> 'completed'), 6, count(*), 6
      from scans
      union all
      select 'repeated_shariah_failed_runs', 'Failed Shariah refresh runs (24h)',
        '/api/market/shariah/refresh', count(*) filter (where status = 'failed'), 1, count(*), 1
      from public.shariah_refresh_runs
      where finished_at between observed_at - interval '24 hours' and observed_at
        and status in ('completed','partial','failed')
      union all
      -- Idle successful ticks must not clear an outstanding evidence failure.
      select 'repeated_shariah_evidence_errors', 'Active symbols with unresolved Shariah evidence errors',
        '/api/market/shariah/refresh', count(*) filter (where shariah_refresh_error is not null), 1, count(*), 0
      from public.market_symbols
      where is_active and not shariah_manual_override and shariah_last_attempted_at is not null
      union all
      select 'api_5xx_rate', 'API requests returning 5xx (24h)', '*',
        (count(*) filter (where status_class = '5xx'))::numeric / nullif(count(*), 0),
        0.05, count(*), 20
      from public.observability_events
      where environment = p_environment and event_type = 'api_metric'
        and status_class in ('2xx','3xx','4xx','5xx')
        and occurred_at between observed_at - interval '24 hours' and observed_at
    )
    select * from metrics where samples >= minimum
  loop
    if rule.value >= rule.threshold then
      insert into public.observability_alerts as incident (
        alert_key, severity, metric_name, route_template, provider, deployment_sha, environment,
        observed_value, threshold_value, sample_count, first_seen_at, last_seen_at, cooldown_until
      ) values (
        rule.key, 'warning', rule.label, rule.route, '*', '*', p_environment,
        rule.value, rule.threshold, rule.samples, observed_at, observed_at, observed_at + interval '1 hour'
      )
      on conflict (alert_key, route_template, provider, deployment_sha, environment) do update set
        observed_value = excluded.observed_value, threshold_value = excluded.threshold_value,
        sample_count = excluded.sample_count, last_seen_at = excluded.last_seen_at,
        first_seen_at = case when incident.resolved_at is null then incident.first_seen_at else excluded.first_seen_at end,
        cooldown_until = case when incident.resolved_at is null and incident.cooldown_until > observed_at
          then incident.cooldown_until else excluded.cooldown_until end,
        resolved_at = null;
    else
      update public.observability_alerts set resolved_at = observed_at
      where alert_key = rule.key and route_template = rule.route and provider = '*'
        and deployment_sha = '*' and environment = p_environment and resolved_at is null;
    end if;
  end loop;
end;
$$;

revoke all on function sfm_private.refresh_operational_alerts(text) from public, anon, authenticated, service_role;

-- Managed Supabase preloads pg_cron. Bare Postgres CI does not. Jobs are
-- activated explicitly on each workload database to preserve environment attribution.
do $$
begin
  if current_setting('cron.database_name', true) = current_database() then
    create extension if not exists pg_cron;
  end if;
end;
$$;

