import React, { useEffect, useState } from 'react';
import { Task, User } from '../../types';
import { useTaskReassignments } from '../../hooks/useTasks';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { TaskPriorityBadge } from './TaskPriorityBadge';
import { TaskStatusBadge } from './TaskStatusBadge';
import { ArrowRightLeft, History, UserRound } from 'lucide-react';

interface ReassignTaskModalProps {
  task: Task | null;
  currentAssignee: User | null;
  teamMembers: User[];
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (taskId: string, newUserId: string, reason?: string) => Promise<void>;
  isLoading?: boolean;
}

export const ReassignTaskModal: React.FC<ReassignTaskModalProps> = ({
  task,
  currentAssignee,
  teamMembers,
  isOpen,
  onClose,
  onConfirm,
  isLoading = false,
}) => {
  const [selectedUserId, setSelectedUserId] = useState('');
  const [reason, setReason] = useState('');

  const { data: reassignmentHistory = [] } = useTaskReassignments(
    isOpen && task ? task.id : undefined
  );

  const currentOwnerId = currentAssignee?.id || task?.userId;
  const availableMembers = teamMembers.filter(
    (member) => member.id !== currentOwnerId && member.role !== 'admin'
  );

  useEffect(() => {
    if (isOpen) {
      setSelectedUserId('');
      setReason('');
    }
  }, [isOpen, task?.id]);

  if (!task) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    await onConfirm(task.id, selectedUserId, reason.trim() || undefined);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Reassign Task"
      description="Transfer this task from the current assignee to another team member."
      maxWidth="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Task Summary */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Task
          </p>
          <p className="text-sm font-bold text-slate-900 break-words">{task.title}</p>
          <div className="flex items-center gap-2 flex-wrap">
            <TaskPriorityBadge priority={task.priority} />
            <TaskStatusBadge status={task.status} />
          </div>
        </div>

        {/* Current Assignee */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-slate-700 tracking-wide uppercase">
            Currently Assigned To
          </span>
          <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700">
            <div className="w-7 h-7 rounded-full overflow-hidden bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              {currentAssignee?.avatar ? (
                <img
                  src={currentAssignee.avatar}
                  alt={currentAssignee.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserRound className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 text-xs sm:text-sm truncate">
                {currentAssignee?.name || task.assignedToName || 'Current Owner'}
              </p>
              {currentAssignee?.email && (
                <p className="text-[11px] text-slate-400 truncate">{currentAssignee.email}</p>
              )}
            </div>
          </div>
        </div>

        {/* New Assignee Selector */}
        {availableMembers.length > 0 ? (
          <>
            <Select
              label="Reassign To *"
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              disabled={isLoading}
              required
            >
              <option value="" disabled>
                Select a team member...
              </option>
              {availableMembers.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.email})
                </option>
              ))}
            </Select>

            <Input
              label="Reason (Optional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Rebalancing workload or assignee on leave"
              maxLength={255}
              disabled={isLoading}
              helperText={`${reason.length}/255 characters`}
            />
          </>
        ) : (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
            No other team members are available to reassign this task to.
          </div>
        )}

        {/* Recent Reassignment History */}
        {reassignmentHistory.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 tracking-wide uppercase">
              <History className="w-3.5 h-3.5 text-slate-400" />
              <span>Reassignment History</span>
            </div>
            <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
              {reassignmentHistory.map((entry) => (
                <div
                  key={entry.id}
                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200/70 text-[11px] text-slate-600 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800">
                      {entry.fromUser?.name || 'Unknown'} &rarr; {entry.toUser?.name || 'Unknown'}
                    </span>
                    <span className="text-[10px] text-slate-400 shrink-0">
                      {new Date(entry.reassignedAt).toLocaleDateString()}
                    </span>
                  </div>
                  {entry.reason && <p className="text-slate-500 italic">"{entry.reason}"</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 pt-3 border-t border-slate-100">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onClose}
            disabled={isLoading}
            className="w-full sm:w-auto"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isLoading}
            disabled={!selectedUserId || availableMembers.length === 0}
            leftIcon={<ArrowRightLeft className="w-3.5 h-3.5" />}
            className="w-full sm:w-auto"
          >
            Reassign Task
          </Button>
        </div>
      </form>
    </Modal>
  );
};
