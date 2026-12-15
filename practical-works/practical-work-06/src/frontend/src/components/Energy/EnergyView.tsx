import { useCallback, useEffect, useState } from "react";
import { Check, RefreshCw } from "lucide-react";
import type {
  EnergyProfile,
  EnergyRange,
  EnergySchedule,
  TaskOut,
} from "../../api/types";
import { tempo } from "../../api/client";
import {
  completeTask,
  errorText,
  openWithToast,
  showToast,
  useApp,
} from "../../state/store";
import {
  dayLabel,
  daysFromToday,
  formatDate,
  formatHour,
  todayISO,
} from "../../lib/dates";
import { PostponeDialog } from "../TasksView/PostponeDialog";
import { EmptyState } from "../ui/EmptyState";
import { PriorityBadge } from "../ui/PriorityBadge";

const hh = (hour: number): string => String(hour).padStart(2, "0");

function EnergyChart({ profile }: { profile: EnergyProfile }) {
  const W = 760;
  const H = 260;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const x = (i: number) => padL + (i * plotW) / 24;
  const y = (v: number) => padT + (1 - v) * plotH;

  const line = profile.buckets
    .map(
      (b, i) =>
        (i === 0 ? "M" : "L") + x(i).toFixed(1) + "," + y(b.score).toFixed(1),
    )
    .join(" ");
  const area =
    line +
    " L" +
    (padL + plotW).toFixed(1) +
    "," +
    (padT + plotH).toFixed(1) +
    " L" +
    padL +
    "," +
    (padT + plotH).toFixed(1) +
    " Z";

  const band = (r: EnergyRange | null, fill: string) => {
    if (!r) return null;
    const x1 = x(r.start);
    const x2 = x(Math.min(r.end + 1, 24));
    return (
      <rect
        x={x1}
        y={padT}
        width={Math.max(x2 - x1, plotW / 24)}
        height={plotH}
        fill={fill}
      />
    );
  };

  return (
    <svg
      viewBox={"0 0 " + W + " " + H}
      className="h-[260px] w-full"
      preserveAspectRatio="none"
      aria-label="Профиль энергии по часам"
    >
      <defs>
        <linearGradient id="energyFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#8FAD97" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#8FAD97" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0, 0.5, 1].map((v) => (
        <g key={v}>
          <line
            x1={padL}
            x2={padL + plotW}
            y1={y(v)}
            y2={y(v)}
            stroke="rgba(255,255,255,0.055)"
            strokeDasharray="2 4"
          />
          <text x={padL - 6} y={y(v) + 3} textAnchor="end" fill="#A8A8A8" fontSize={12}>
            {v}
          </text>
        </g>
      ))}
      {[0, 6, 12, 18, 23].map((hour) => (
        <text
          key={hour}
          x={x(hour)}
          y={H - 6}
          textAnchor="middle"
          fill="#A8A8A8"
          fontSize={12}
        >
          {hour}
        </text>
      ))}
      {band(profile.peak, "rgba(107,142,113,0.08)")}
      {band(profile.valley, "rgba(117,117,117,0.05)")}
      <path d={area} fill="url(#energyFill)" />
      <path d={line} fill="none" stroke="#8FAD97" strokeWidth={2} strokeLinejoin="round" />
    </svg>
  );
}

export function EnergyView() {
  const { dispatch } = useApp();
  const [profile, setProfile] = useState<EnergyProfile | null>(null);
  const [schedule, setSchedule] = useState<EnergySchedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [postponeTarget, setPostponeTarget] = useState<TaskOut | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [p, s] = await Promise.all([
        tempo.energy.profile(30),
        tempo.energy.schedule(todayISO()),
      ]);
      setProfile(p);
      setSchedule(s);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await tempo.seed();
      showToast(dispatch, "Демо-данные загружены", "success");
      await load();
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    } finally {
      setSeeding(false);
    }
  };

  const handleComplete = async (task: TaskOut) => {
    try {
      await completeTask(dispatch, task.id);
      showToast(dispatch, "Задача выполнена", "success");
      await load();
    } catch (err) {
      showToast(dispatch, errorText(err), "error");
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[900px] px-8 py-10">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Энергия</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Профиль продуктивности по истории завершённых задач · 30 дней
            </p>
          </div>
          <button className="btn-ghost btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> Обновить
          </button>
        </header>

        {error ? (
          <EmptyState
            title="Не удалось загрузить профиль"
            hint={error}
            action={{ label: "Повторить", onClick: () => void load() }}
          />
        ) : loading || !profile ? (
          <EmptyState title="Загрузка…" />
        ) : !profile.has_data ? (
          <EmptyState
            title="Пока нет данных об энергии"
            hint="Профиль строится по истории завершённых задач: выполните несколько задач, и здесь появятся пики и спады. Можно также загрузить демо-данные."
            action={{
              label: seeding ? "Загрузка…" : "Загрузить демо-данные",
              onClick: () => void handleSeed(),
            }}
          />
        ) : (
          <>
            <div className="mt-6 grid grid-cols-3 gap-3 max-sm:grid-cols-1">
              <div className="rounded-card border border-line bg-ink-850/70 px-4 py-3.5 shadow-soft">
                <div className="text-xs uppercase tracking-[0.08em] text-fg-muted">
                  Пик продуктивности
                </div>
                <div className="mt-1 text-lg font-semibold text-sage-300">
                  {profile.peak ? hh(profile.peak.start) + "–" + hh(profile.peak.end) : "—"}
                </div>
              </div>
              <div className="rounded-card border border-line bg-ink-850/70 px-4 py-3.5 shadow-soft">
                <div className="text-xs uppercase tracking-[0.08em] text-fg-muted">
                  Спад энергии
                </div>
                <div className="mt-1 text-lg font-semibold text-fg-soft">
                  {profile.valley ? hh(profile.valley.start) + "–" + hh(profile.valley.end) : "—"}
                </div>
              </div>
              <div className="rounded-card border border-line bg-ink-850/70 px-4 py-3.5 shadow-soft">
                <div className="text-xs uppercase tracking-[0.08em] text-fg-muted">
                  Событий в профиле
                </div>
                <div className="mt-1 text-lg font-semibold">
                  {profile.sample_size}
                  <span className="ml-2 text-xs font-normal text-fg-muted">
                    за {profile.days} дн.
                  </span>
                </div>
              </div>
            </div>
            <div className="mt-3 rounded-card border border-line bg-ink-850/70 p-3 shadow-soft">
              <EnergyChart profile={profile} />
            </div>
            <div className="mt-2 flex items-center gap-5 text-xs text-fg-muted">
              <span className="flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full bg-sage-400" /> пик
              </span>
              <span className="flex items-center gap-1.5">
                <i className="h-2 w-2 rounded-full bg-fg-muted/60" /> спад
              </span>
              <span>оценка энергии по часам суток (0–1)</span>
            </div>
          </>
        )}

        <section className="mt-8">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold tracking-tight">План на сегодня</h2>
            <span className="text-xs text-fg-muted">{formatDate(todayISO())}</span>
          </div>
          {!schedule ? (
            <div className="text-sm text-fg-muted">Загрузка…</div>
          ) : schedule.items.length === 0 ? (
            <div className="text-sm text-fg-muted">
              На сегодня задач нет — добавьте задачу на экране задач.
            </div>
          ) : (
            <div className="space-y-1.5">
              {schedule.items.map((entry, i) => {
                const t = entry.task;
                const overdue = t.due_date != null && daysFromToday(t.due_date) < 0;
                return (
                  <div
                    key={i}
                    className="flex items-center gap-3 rounded-card border border-line bg-ink-850/70 px-4 py-3 shadow-soft"
                  >
                    <span className="w-11 shrink-0 font-mono text-xs text-sage-300">
                      {entry.suggested_start_hour != null
                        ? formatHour(entry.suggested_start_hour)
                        : "—"}
                    </span>
                    <button
                      className="min-w-0 flex-1 truncate text-left text-sm text-fg transition-colors duration-150 hover:text-sage-300"
                      title={t.title}
                      onClick={() => openWithToast(dispatch, "task", t.id)}
                    >
                      {t.title}
                    </button>
                    <PriorityBadge priority={t.priority} />
                    {entry.source === "backlog" && (
                      <span className="rounded-full border border-line bg-white/[0.04] px-2 py-0.5 text-xs text-fg-muted">
                        backlog
                      </span>
                    )}
                    {t.due_date != null && (
                      <span
                        className={
                          "hidden text-xs md:block " +
                          (overdue ? "text-clay" : "text-fg-muted")
                        }
                      >
                        {dayLabel(t.due_date)}
                      </span>
                    )}
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        className="btn-primary btn-sm"
                        onClick={() => void handleComplete(t)}
                      >
                        <Check size={13} strokeWidth={2.5} /> Готово
                      </button>
                      <button
                        className="btn-ghost btn-sm"
                        onClick={() => setPostponeTarget(t)}
                      >
                        Перенести
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
      {postponeTarget && (
        <PostponeDialog
          task={postponeTarget}
          onClose={() => setPostponeTarget(null)}
          onDone={() => {
            setPostponeTarget(null);
            void load();
          }}
        />
      )}
    </div>
  );
}
