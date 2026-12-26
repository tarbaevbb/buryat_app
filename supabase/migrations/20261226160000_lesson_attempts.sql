-- A retry after a lost response must return the original reward, even if the
-- best score has changed. Older clients can still call fn_award_lesson.
create table if not exists public.lesson_attempts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  attempt_id uuid not null,
  lesson_id text not null,
  score integer not null check (score between 0 and 100),
  xp integer not null,
  primary key (user_id, attempt_id),
  foreign key (user_id, lesson_id) references public.user_progress(user_id,lesson_id) on delete cascade on update cascade
);
alter table public.lesson_attempts enable row level security;
revoke all on public.lesson_attempts from public, anon, authenticated;

create or replace function public.fn_award_attempt(
  p_attempt_id uuid, p_lesson_id text, p_score integer, p_revision uuid
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  revision uuid;
  receipt public.lesson_attempts%rowtype;
  reward integer;
begin
  if actor is null then raise insufficient_privilege; end if;
  if p_attempt_id is null or p_score is null or p_score not between 0 and 100 then
    raise exception 'invalid attempt';
  end if;
  insert into public.profiles(id) values(actor) on conflict(id) do nothing;
  -- Serialize attempts for the same player before reading the previous record.
  select progress_revision into revision from public.profiles where id=actor for update;
  if revision is distinct from p_revision then raise exception 'progress revision changed'; end if;
  select * into receipt from public.lesson_attempts where user_id=actor and attempt_id=p_attempt_id;
  if found then
    if receipt.lesson_id is distinct from p_lesson_id or receipt.score <> p_score then
      raise exception 'attempt conflict';
    end if;
    return receipt.xp;
  end if;

  -- The result and accuracy both measure first-try answers.
  select xp into strict reward from public.fn_award_lesson(p_lesson_id,p_score,p_score);
  insert into public.lesson_attempts(user_id,attempt_id,lesson_id,score,xp)
    values(actor,p_attempt_id,p_lesson_id,p_score,reward);
  return reward;
end $$;
revoke all on function public.fn_award_attempt(uuid,text,integer,uuid) from public,anon;
grant execute on function public.fn_award_attempt(uuid,text,integer,uuid) to authenticated;
