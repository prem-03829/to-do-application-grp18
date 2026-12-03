import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Task } from '../../types';
import { SavedDailyPlan } from '../../lib/dailyPlanStore';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/Card';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { TaskPriorityBadge } from '../tasks/TaskPriorityBadge';
import {
  CalendarDays,
  Clock,
  Sparkles,
  RefreshCw,
  Trash2,
  CheckCircle2,
  Check,
  X,
  Cpu,
  AlertCircle,
  Coffee,
  Info,
} from 'lucide-react';
import {
  computeStopState,
  computeTimeRemaining,
  formatDateShort,
  formatDateTime12h,
  formatTime12h,
  getStopStateExplanation,
  parseTimeToMinutes,
  StopState,
} from '../../lib/routeProgress';

interface TodayPlanCardProps {
  plan: SavedDailyPlan | null;
  tasks: Task[];
  onOpenPlanModal: (startTime?: string, endTime?: string) => void;
  onClearPlan: () => void;
  onViewTask?: (task: Task) => void;
}

export const TodayPlanCard: React.FC<TodayPlanCardProps> = ({
  plan,
  tasks,
  onOpenPlanModal,
  onClearPlan,
  onViewTask,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  // Live clock: current local Date and total minutes; updates every 60 seconds
  const [currentDate, setCurrentDate] = useState<Date>(() => new Date());
  const previousMinuteRef = useRef<number>(new Date().getMinutes());
  const [minuteChanged, setMinuteChanged] = useState<boolean>(false);

  useEffect(() => {
    const updateTime = () => {
      const d = new Date();
      setCurrentDate(d);
      if (d.getMinutes() !== previousMinuteRef.current) {
        previousMinuteRef.current = d.getMinutes();
        setMinuteChanged((prev) => !prev);
      }
    };

    updateTime();
    const interval = setInterval(updateTime, 60000);
    return () => clearInterval(interval);
  }, []);

  const nowMinutes = currentDate.getHours() * 60 + currentDate.getMinutes();
  const liveClockFormatted = `${formatDateShort(currentDate)} | ${formatDateTime12h(currentDate)}`;

  // Map tasks by string ID for instant lookup
  const taskMap = useMemo(() => {
    return new Map<string, Task>(tasks.map((t) => [String(t.id), t]));
  }, [tasks]);

  // Compute states for all plan stops in sequence
  const {
    stops,
    doneCount,
    missedCount,
    taskStopsCount,
    timeRemainingText,
    isWindowEnded,
    planWindowFormatted,
    nowIndex,
    nowInsideSlot,
  } = useMemo(() => {
    if (!plan || !plan.plan || plan.plan.length === 0) {
      return {
        stops: [],
        doneCount: 0,
        missedCount: 0,
        taskStopsCount: 0,
        timeRemainingText: '',
        isWindowEnded: false,
        planWindowFormatted: '',
        nowIndex: -1,
        nowInsideSlot: false,
      };
    }

    let foundFirstUpcoming = false;
    let done = 0;
    let missed = 0;
    let totalTaskStops = 0;
    let insideSlot = false;

    const computedStops = plan.plan.map((slot) => {
      const isBreak =
        slot.taskId === undefined ||
        slot.taskId === null ||
        slot.taskId === 0 ||
        String(slot.taskId).trim() === '' ||
        String(slot.taskId).toLowerCase() === 'break';

      const task = isBreak ? undefined : taskMap.get(String(slot.taskId));

      // Candidate for first upcoming?
      let candidateForFirstUpcoming = false;
      if (!isBreak && task && task.status !== 'completed') {
        const startMin = parseTimeToMinutes(slot.start);
        if (startMin !== null && startMin > nowMinutes && !foundFirstUpcoming) {
          candidateForFirstUpcoming = true;
          foundFirstUpcoming = true;
        }
      }

      const state: StopState = computeStopState(task, slot, nowMinutes, candidateForFirstUpcoming);

      if (state === 'now') {
        insideSlot = true;
      }

      if (!isBreak) {
        totalTaskStops += 1;
        if (state === 'done') done += 1;
        if (state === 'missed') missed += 1;
      }

      return {
        slot,
        task,
        state,
        isBreak,
      };
    });

    const timeLeft = computeTimeRemaining(plan.endTime, nowMinutes);
    const endWindowMin = parseTimeToMinutes(plan.endTime);
    const windowEnded = endWindowMin !== null && nowMinutes >= endWindowMin;

    const windowFmt = `${formatTime12h(plan.startTime)} to ${formatTime12h(plan.endTime)}`;

    // Determine position of Now line (between stops) if not inside a slot:
    // We find how many slots have completely ended (end <= nowMinutes)
    let insertAfterIndex = -1;
    if (!insideSlot && computedStops.length > 0) {
      for (let i = 0; i < computedStops.length; i++) {
        const sEnd = parseTimeToMinutes(computedStops[i].slot.end);
        if (sEnd !== null && sEnd <= nowMinutes) {
          insertAfterIndex = i;
        }
      }
    }

    return {
      stops: computedStops,
      doneCount: done,
      missedCount: missed,
      taskStopsCount: totalTaskStops,
      timeRemainingText: timeLeft,
      isWindowEnded: windowEnded,
      planWindowFormatted: windowFmt,
      nowIndex: insertAfterIndex,
      nowInsideSlot: insideSlot,
    };
  }, [plan, taskMap, nowMinutes]);

  // Overall progress bar percentages
  const donePct = taskStopsCount > 0 ? (doneCount / taskStopsCount) * 100 : 0;
  const missedPct = taskStopsCount > 0 ? (missedCount / taskStopsCount) * 100 : 0;
  const remainingPct = Math.max(0, 100 - donePct - missedPct);

  if (!plan) {
    return (
      <Card className="border border-slate-200/90 shadow-2xs">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="space-y-1">
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <CalendarDays className="w-5 h-5 text-indigo-600" />
              <span>Today's Plan</span>
            </CardTitle>
            <CardDescription className="text-[13px] text-slate-500">
              AI-generated realistic timetable based on your tasks
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <div className="p-8 text-center bg-slate-50/60 border border-dashed border-slate-200 rounded-xl space-y-3">
            <div className="w-10 h-10 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h4 className="text-[15px] font-semibold text-slate-900">
                No schedule planned for today yet
              </h4>
              <p className="text-[13px] text-slate-500 max-w-md mx-auto">
                Generate an intelligent, conflict-free timetable for today's active tasks with Groq and Gemini.
              </p>
            </div>
            <div className="pt-1">
              <Button
                size="sm"
                onClick={() => onOpenPlanModal()}
                leftIcon={<Sparkles className="w-4 h-4" />}
                className="text-[13px]"
              >
                Plan my day
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const handleConfirmClear = () => {
    onClearPlan();
    setConfirmClear(false);
  };

  const planDateFormatted = formatDateShort(plan.date);

  return (
    <Card className="border border-slate-200/90 shadow-2xs">
      <CardHeader className="pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-2 flex-1 min-w-0">
          {/* Title Row & Date */}
          <div className="flex items-center gap-2 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2 text-slate-900">
              <CalendarDays className="w-5 h-5 text-indigo-600" />
              <span>Plan for {planDateFormatted}</span>
            </CardTitle>

            {plan.provider && (
              <Badge
                variant={plan.provider.toLowerCase() === 'groq' ? 'purple' : 'primary'}
                size="sm"
                className="uppercase font-semibold text-[11px] py-0.5"
              >
                <Cpu className="w-3 h-3 mr-1" />
                Powered by {plan.provider}
              </Badge>
            )}
          </div>

          {/* Section 1: Live Clock & Plan Window */}
          <div className="flex items-center gap-3 flex-wrap text-[13px] font-medium text-slate-700">
            <div
              className="flex items-center gap-1.5"
              aria-live="polite"
              key={String(minuteChanged)}
            >
              <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="font-semibold text-slate-800">{liveClockFormatted}</span>
            </div>
            <span className="text-slate-300 hidden sm:inline" aria-hidden="true">•</span>
            <div className="text-slate-600">
              Plan window: <span className="font-semibold text-slate-800">{planWindowFormatted}</span>
            </div>
          </div>

          {/* AI Plan Summary */}
          <CardDescription className="text-[13px] text-slate-700 font-medium leading-relaxed pt-0.5">
            {plan.summary}
          </CardDescription>

          {/* Overall Progress: Bar, Stats & Time Remaining */}
          <div className="pt-2 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <div className="flex items-center gap-2.5 font-semibold text-slate-800">
                <span>
                  {doneCount} of {taskStopsCount} done
                </span>
                {missedCount > 0 && (
                  <span className="flex items-center gap-1 font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                    <AlertCircle className="w-3.5 h-3.5" />
                    <span>{missedCount} missed</span>
                  </span>
                )}
              </div>

              <div className="text-[13px] font-medium text-slate-500 tabular-nums">
                {timeRemainingText}
              </div>
            </div>

            {/* Segmented Progress Bar: Green (done), Red (missed), Grey (remaining) */}
            <div
              className="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden flex"
              role="progressbar"
              aria-valuenow={doneCount}
              aria-valuemin={0}
              aria-valuemax={taskStopsCount}
              aria-label={`Daily plan progress: ${doneCount} of ${taskStopsCount} completed, ${missedCount} missed`}
            >
              {donePct > 0 && (
                <div
                  style={{ width: `${donePct}%` }}
                  className="bg-emerald-500 transition-all duration-300"
                />
              )}
              {missedPct > 0 && (
                <div
                  style={{ width: `${missedPct}%` }}
                  className="bg-rose-500 transition-all duration-300"
                />
              )}
              {remainingPct > 0 && (
                <div
                  style={{ width: `${remainingPct}%` }}
                  className="bg-slate-300/80 transition-all duration-300"
                />
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons: Regenerate & Clear */}
        <div className="flex items-center gap-2 shrink-0 self-start">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onOpenPlanModal(plan.startTime, plan.endTime)}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            className="text-[13px]"
          >
            Regenerate
          </Button>

          {confirmClear ? (
            <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
              <span className="text-[12px] font-medium text-rose-700">Clear plan?</span>
              <button
                type="button"
                onClick={handleConfirmClear}
                className="text-[12px] font-bold text-rose-700 hover:text-rose-900 px-1 py-0.5 rounded hover:bg-rose-100 transition-colors"
              >
                Yes
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="text-[12px] text-slate-600 hover:text-slate-900 px-1 py-0.5 rounded hover:bg-rose-100/50 transition-colors"
              >
                No
              </button>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmClear(true)}
              leftIcon={<Trash2 className="w-3.5 h-3.5 text-slate-500" />}
              className="text-[13px] text-slate-700 hover:text-rose-600 hover:border-rose-200"
            >
              Clear
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-2 space-y-4">
        {/* Section 4: Window Ended Banner */}
        {isWindowEnded && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[13px]">
            <div className="flex items-center gap-2 text-slate-800">
              <Info className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                Today's planning window ({planWindowFormatted}) has ended.
              </span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => onOpenPlanModal()}
              leftIcon={<Sparkles className="w-3.5 h-3.5 text-indigo-600" />}
              className="text-[13px] shrink-0 self-start sm:self-auto"
            >
              Plan again
            </Button>
          </div>
        )}

        {stops.length === 0 ? (
          <div className="p-6 text-center bg-slate-50 rounded-xl text-[13px] text-slate-500">
            No scheduled items recorded in this plan.
          </div>
        ) : (
          /* Route-Style Vertical Progress Timeline */
          <div className="relative pl-2 sm:pl-4 space-y-0">
            {/* If current time is BEFORE the first slot and not inside any slot, show Now line at the top */}
            {!nowInsideSlot && nowIndex === -1 && (
              <NowMarkerLine timeLabel={formatDateTime12h(currentDate)} />
            )}

            {stops.map((stopItem, idx) => {
              const { slot, task, state, isBreak } = stopItem;
              const isFirst = idx === 0;
              const isLast = idx === stops.length - 1;

              const lineColor =
                state === 'done'
                  ? 'bg-emerald-400'
                  : state === 'missed'
                  ? 'bg-rose-400'
                  : 'bg-slate-200';

              const taskTitle = isBreak
                ? 'Break'
                : task
                ? task.title
                : 'Task removed';

              const stateLabelText =
                state === 'done'
                  ? 'Done'
                  : state === 'missed'
                  ? 'Missed'
                  : state === 'now'
                  ? 'Now'
                  : state === 'up_next'
                  ? 'Up next'
                  : state === 'removed'
                  ? 'Task removed'
                  : isBreak
                  ? 'Break'
                  : 'Upcoming';

              const explanation = getStopStateExplanation(state, slot);
              const ariaLabel = `${taskTitle}, ${slot.start} to ${slot.end}, ${stateLabelText}. ${explanation}`;

              return (
                <React.Fragment key={idx}>
                  <div
                    role="listitem"
                    aria-label={ariaLabel}
                    className="relative flex items-start gap-3 sm:gap-4 group min-h-[56px]"
                  >
                    {/* Continuous Left Route Line & Circular Stop Pin */}
                    <div className="relative flex flex-col items-center shrink-0 self-stretch w-7 sm:w-8">
                      {!isFirst && (
                        <div
                          className={`w-0.5 flex-1 ${lineColor} transition-colors duration-300`}
                          aria-hidden="true"
                        />
                      )}

                      {/* Circular Stop Node */}
                      <div className="my-1 shrink-0 z-10 flex items-center justify-center">
                        {isBreak ? (
                          <div
                            className="w-5 h-5 rounded-full bg-slate-100 border border-slate-300 text-slate-400 flex items-center justify-center"
                            title="Break"
                          >
                            <Coffee className="w-2.5 h-2.5" />
                          </div>
                        ) : state === 'done' ? (
                          <div
                            className="w-6 h-6 rounded-full bg-emerald-600 text-white shadow-xs flex items-center justify-center ring-4 ring-emerald-50"
                            title="Done"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        ) : state === 'missed' ? (
                          <div
                            className="w-6 h-6 rounded-full bg-rose-600 text-white shadow-xs flex items-center justify-center ring-4 ring-rose-50"
                            title="Missed"
                          >
                            <X className="w-3.5 h-3.5 stroke-[3]" />
                          </div>
                        ) : state === 'now' ? (
                          <div
                            className="w-7 h-7 rounded-full bg-indigo-600 text-white shadow-md flex items-center justify-center ring-4 ring-indigo-100 animate-pulse"
                            title="Current slot"
                          >
                            <Clock className="w-3.5 h-3.5" />
                          </div>
                        ) : state === 'removed' ? (
                          <div
                            className="w-5 h-5 rounded-full bg-slate-100 border border-slate-300 text-slate-400 flex items-center justify-center"
                            title="Task removed"
                          >
                            <div className="w-2 h-2 rounded-full bg-slate-300" />
                          </div>
                        ) : (
                          <div
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                              state === 'up_next'
                                ? 'border-indigo-500 bg-white ring-2 ring-indigo-50'
                                : 'border-slate-300 bg-white'
                            }`}
                            title={state === 'up_next' ? 'Up next' : 'Upcoming'}
                          >
                            <div
                              className={`w-1.5 h-1.5 rounded-full ${
                                state === 'up_next' ? 'bg-indigo-600' : 'bg-slate-300'
                              }`}
                            />
                          </div>
                        )}
                      </div>

                      {!isLast && (
                        <div
                          className={`w-0.5 flex-1 ${lineColor} transition-colors duration-300`}
                          aria-hidden="true"
                        />
                      )}
                    </div>

                    {/* Stop Content Row */}
                    <div
                      className={`flex-1 min-w-0 pb-3 pt-0.5 rounded-xl transition-all ${
                        state === 'now'
                          ? 'p-3 bg-indigo-50/50 border border-indigo-100 mb-2 shadow-2xs'
                          : ''
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1">
                        <div className="space-y-1 flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {/* Time Range */}
                            <span
                              className={`text-[13px] font-semibold tabular-nums shrink-0 ${
                                state === 'missed'
                                  ? 'text-rose-600'
                                  : state === 'now'
                                  ? 'text-indigo-700'
                                  : state === 'done'
                                  ? 'text-slate-500'
                                  : 'text-slate-800'
                              }`}
                            >
                              {slot.start} - {slot.end}
                            </span>

                            {/* State Tag Badge */}
                            {state === 'done' && (
                              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Done</span>
                              </span>
                            )}

                            {state === 'missed' && (
                              <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-200">
                                <X className="w-3.5 h-3.5 text-rose-600" />
                                <span>Missed</span>
                              </span>
                            )}

                            {state === 'now' && (
                              <span className="inline-flex items-center gap-1 text-[12px] font-bold text-indigo-700 bg-indigo-100/80 px-2.5 py-0.5 rounded-md border border-indigo-200 uppercase tracking-wide">
                                <Clock className="w-3 h-3 text-indigo-600" />
                                <span>Now</span>
                              </span>
                            )}

                            {state === 'up_next' && (
                              <span className="inline-flex items-center text-[12px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200">
                                <span>Up next</span>
                              </span>
                            )}

                            {/* Task Title */}
                            {isBreak ? (
                              <span className="text-[13px] font-medium text-slate-500 italic">
                                Break
                              </span>
                            ) : state === 'removed' ? (
                              <span className="text-[13px] italic text-slate-400 font-medium">
                                Task removed
                              </span>
                            ) : (
                              <h4
                                onClick={() => task && onViewTask?.(task)}
                                className={`text-[13px] font-semibold truncate ${
                                  state === 'done'
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900 cursor-pointer hover:text-indigo-600'
                                }`}
                              >
                                {task?.title}
                              </h4>
                            )}

                            {/* Priority Badge */}
                            {task && (
                              <TaskPriorityBadge
                                priority={task.priority}
                                showIcon={true}
                                className="py-0 text-[11px]"
                              />
                            )}
                          </div>

                          {/* Section 3: Plain Text Explanation of State */}
                          {explanation && (
                            <p className="text-[13px] text-slate-700 font-normal leading-normal">
                              {explanation}
                            </p>
                          )}

                          {/* Scheduling Note */}
                          {slot.note && (
                            <p className="text-[13px] text-slate-500 italic truncate max-w-xl">
                              "{slot.note}"
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Now marker line between stops if current time falls between this stop and next */}
                  {!nowInsideSlot && nowIndex === idx && (
                    <NowMarkerLine timeLabel={formatDateTime12h(currentDate)} />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Section 3: State Legend at the bottom of the card */}
        <div className="pt-3 border-t border-slate-200/80">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            <span>Route Legend</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[13px] text-slate-700">
            {/* Done */}
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 rounded-full bg-emerald-600 flex items-center justify-center text-white shrink-0">
                <Check className="w-2.5 h-2.5 stroke-[3]" />
              </div>
              <span className="font-medium">Done (Completed)</span>
            </div>

            {/* Missed */}
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 rounded-full bg-rose-600 flex items-center justify-center text-white shrink-0">
                <X className="w-2.5 h-2.5 stroke-[3]" />
              </div>
              <span className="font-medium">Missed (Past slot)</span>
            </div>

            {/* Now */}
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 rounded-full bg-indigo-600 flex items-center justify-center text-white ring-2 ring-indigo-200 shrink-0">
                <Clock className="w-2.5 h-2.5" />
              </div>
              <span className="font-medium">Now (Active window)</span>
            </div>

            {/* Up next */}
            <div className="flex items-center gap-2">
              <div className="w-3.5 h-3.5 rounded-full border-2 border-indigo-500 bg-white flex items-center justify-center shrink-0">
                <div className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
              </div>
              <span className="font-medium">Up next (Upcoming)</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

// Sub-component: Thin Horizontal "Now" Line
const NowMarkerLine: React.FC<{ timeLabel: string }> = ({ timeLabel }) => {
  return (
    <div
      className="relative flex items-center my-1.5 pl-0.5 pr-2 py-0.5 select-none"
      role="separator"
      aria-label={`Current time marker: ${timeLabel}`}
    >
      {/* Node / marker dot */}
      <div className="w-7 sm:w-8 flex items-center justify-center shrink-0">
        <span className="w-2.5 h-2.5 rounded-full bg-indigo-600 ring-4 ring-indigo-100 animate-pulse" />
      </div>

      {/* Line and label */}
      <div className="flex items-center gap-2 flex-1">
        <div className="h-0.5 bg-indigo-600 flex-1 rounded-full" />
        <span className="text-[12px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md whitespace-nowrap shadow-2xs">
          Now ({timeLabel})
        </span>
        <div className="h-0.5 bg-indigo-600 w-4 rounded-full" />
      </div>
    </div>
  );
};
