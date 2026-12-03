import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Task, DailyPlanResponse } from '../../types';
import { aiService } from '../../services/aiService';
import { useAuth } from '../../context/AuthContext';
import { dailyPlanStore } from '../../lib/dailyPlanStore';
import { getRoundedUpStartTime, parseTimeToMinutes } from '../../lib/routeProgress';
import {
  CalendarDays,
  Clock,
  Sparkles,
  AlertCircle,
  RefreshCw,
  Cpu,
  CheckCircle,
} from 'lucide-react';

interface DailyPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: Task[];
  onViewTask?: (task: Task) => void;
  initialStartTime?: string;
  initialEndTime?: string;
}

export const DailyPlanModal: React.FC<DailyPlanModalProps> = ({
  isOpen,
  onClose,
  tasks,
  onViewTask,
  initialStartTime,
  initialEndTime,
}) => {
  const { user } = useAuth();

  const getDefaultTimes = () => {
    const rounded = getRoundedUpStartTime();
    const defaultStart = initialStartTime || rounded.time;
    const defaultEnd = initialEndTime || '18:00';
    return { start: defaultStart, end: defaultEnd };
  };

  const [startTime, setStartTime] = useState(() => getDefaultTimes().start);
  const [endTime, setEndTime] = useState(() => getDefaultTimes().end);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planData, setPlanData] = useState<DailyPlanResponse | null>(null);

  // Sync initial times if modal re-opens with new props
  useEffect(() => {
    if (isOpen) {
      if (initialStartTime) {
        setStartTime(initialStartTime);
      } else {
        const rounded = getRoundedUpStartTime();
        setStartTime(rounded.time);
      }

      if (initialEndTime) {
        setEndTime(initialEndTime);
      } else {
        setEndTime('18:00');
      }
    }
  }, [isOpen, initialStartTime, initialEndTime]);

  const activeTasks = tasks.filter((t) => t.status !== 'completed');
  const taskMap = new Map(tasks.map((t) => [String(t.id), t]));

  const handleGeneratePlan = async () => {
    setError(null);

    const startMin = parseTimeToMinutes(startTime);
    const endMin = parseTimeToMinutes(endTime);

    if (startMin === null || endMin === null) {
      setError('Please provide valid start and end times in HH:MM format.');
      return;
    }

    if (endMin <= startMin) {
      setError('Please pick an end time later than the start time.');
      return;
    }

    setLoading(true);
    try {
      const res = await aiService.dailyPlan(startTime, endTime);
      setPlanData(res);
      // Auto-save to dailyPlanStore
      dailyPlanStore.save(user?.id, {
        startTime,
        endTime,
        summary: res.summary,
        provider: res.provider,
        plan: res.plan,
      });
    } catch (err: any) {
      const msg =
        err?.response?.data?.error ||
        err?.message ||
        'Failed to generate daily plan. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const getPriorityBadgeVariant = (priority?: string) => {
    switch (priority) {
      case 'high':
        return 'danger';
      case 'medium':
        return 'warning';
      case 'low':
        return 'primary';
      default:
        return 'default';
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Daily AI Schedule Planner"
      description="Let AI structure your uncompleted tasks into a realistic, conflict-free timetable for today."
      maxWidth="xl"
    >
      <div className="space-y-5 py-1">
        {/* Time Window Configuration & Generate Controls */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">
            <div className="grid grid-cols-2 gap-3 w-full sm:w-auto">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Start Time
                </label>
                <div className="relative">
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    disabled={loading}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 disabled:opacity-60"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  End Time
                </label>
                <div className="relative">
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    disabled={loading}
                    className="w-full px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 disabled:opacity-60"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button
                onClick={handleGeneratePlan}
                isLoading={loading}
                disabled={loading || activeTasks.length === 0}
                leftIcon={
                  planData ? (
                    <RefreshCw className="w-4 h-4" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )
                }
                className="w-full sm:w-auto"
              >
                {planData ? 'Regenerate Plan' : 'Generate Plan'}
              </Button>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
            <span>
              Available pending/in-progress tasks:{' '}
              <strong className="text-slate-800">{activeTasks.length}</strong>
            </span>
            <span className="text-[11px] text-slate-400">
              Provider order: Groq → Gemini Fallback
            </span>
          </div>
        </div>

        {/* Error message */}
        {error && (
          <div className="flex items-start gap-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs sm:text-sm animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
            <div className="flex-1">{error}</div>
          </div>
        )}

        {/* Plan Header & Summary */}
        {planData && (
          <div className="space-y-4 animate-in fade-in">
            <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-600" />
                  <span className="text-xs font-bold uppercase tracking-wider text-indigo-700">
                    Daily Schedule Summary
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-slate-700 font-medium">
                  {planData.summary}
                </p>
              </div>

              {planData.provider && (
                <Badge
                  variant={planData.provider === 'groq' ? 'purple' : 'primary'}
                  size="sm"
                  className="shrink-0 uppercase font-semibold text-[10px]"
                >
                  <Cpu className="w-3 h-3 mr-1" />
                  Powered by {planData.provider}
                </Badge>
              )}
            </div>

            {/* Timetable Items */}
            <div className="space-y-2.5 max-h-[400px] overflow-y-auto pr-1">
              {planData.plan.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-200 rounded-xl">
                  <CheckCircle className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">
                    No scheduled items for this window
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Either no tasks fit the time window or all tasks are already complete.
                  </p>
                </div>
              ) : (
                planData.plan.map((item, idx) => {
                  const task = taskMap.get(String(item.taskId));
                  const title = task ? task.title : `Task #${item.taskId}`;
                  const priority = task?.priority;
                  const dueDate = task?.dueDate;

                  return (
                    <div
                      key={idx}
                      className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white hover:bg-slate-50/80 border border-slate-200/90 hover:border-indigo-200 rounded-xl transition-all shadow-2xs"
                    >
                      <div className="flex items-start gap-3">
                        <div className="shrink-0 flex items-center justify-center gap-1 px-2.5 py-1 bg-slate-100 group-hover:bg-indigo-50 border border-slate-200 group-hover:border-indigo-200 text-slate-700 group-hover:text-indigo-700 rounded-lg text-xs font-semibold tabular-nums">
                          <Clock className="w-3 h-3" />
                          <span>
                            {item.start} - {item.end}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4
                              onClick={() => task && onViewTask?.(task)}
                              className={`text-sm font-semibold text-slate-900 ${
                                task ? 'cursor-pointer hover:text-indigo-600 underline-offset-2 hover:underline' : ''
                              }`}
                            >
                              {title}
                            </h4>
                            {priority && (
                              <Badge
                                variant={getPriorityBadgeVariant(priority)}
                                size="sm"
                                className="text-[10px] capitalize py-0"
                              >
                                {priority}
                              </Badge>
                            )}
                            {dueDate && (
                              <span className="text-[11px] text-slate-400 flex items-center gap-1">
                                <CalendarDays className="w-3 h-3" />
                                {dueDate}
                              </span>
                            )}
                          </div>

                          {item.note && (
                            <p className="text-xs text-slate-500 font-normal italic">
                              "{item.note}"
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {!planData && !loading && (
          <div className="p-8 text-center bg-slate-50/60 border border-dashed border-slate-200 rounded-xl text-slate-500">
            <Sparkles className="w-8 h-8 text-indigo-400 mx-auto mb-2 opacity-80" />
            <p className="text-sm font-medium text-slate-700">
              Ready to generate your AI Daily Schedule
            </p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1">
              Select your working hours above and click "Generate Plan" to organize today's tasks with Groq and Gemini.
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
};
