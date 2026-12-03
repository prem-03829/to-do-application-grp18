import React from 'react';
import { Task } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useUsers } from '../../hooks/useTasks';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { AlertTriangle } from 'lucide-react';

interface DeleteConfirmDialogProps {
  task: Task | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  isLoading?: boolean;
}

export const DeleteConfirmDialog: React.FC<DeleteConfirmDialogProps> = ({
  task,
  isOpen,
  onClose,
  onConfirm,
  isLoading = false,
}) => {
  const { user: currentUser } = useAuth();
  const { data: users = [] } = useUsers();

  if (!task) return null;

  const isAdminDeletingOthersTask =
    currentUser?.role === 'admin' && task.userId !== currentUser.id;
  const ownerName = isAdminDeletingOthersTask
    ? task.assignedToName || users.find((u) => u.id === task.userId)?.name
    : undefined;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth="sm"
      footer={
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 w-full">
          <Button variant="secondary" size="sm" onClick={onClose} disabled={isLoading} className="w-full sm:w-auto">
            Cancel
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onConfirm}
            isLoading={isLoading}
            className="w-full sm:w-auto"
          >
            Delete Task
          </Button>
        </div>
      }
    >
      <div className="text-center space-y-3 py-2">
        <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-slate-900">Delete this task?</h3>
        <p className="text-xs text-slate-500 leading-relaxed max-w-xs mx-auto">
          {ownerName ? (
            <>
              Delete <span className="font-semibold text-slate-700">"{task.title}"</span> owned by{' '}
              <span className="font-semibold text-slate-700">{ownerName}</span>? This cannot be undone.
            </>
          ) : (
            <>
              Are you sure you want to delete <span className="font-semibold text-slate-700">"{task.title}"</span>? This action cannot be undone.
            </>
          )}
        </p>
      </div>
    </Modal>
  );
};
