import React, { useState, useRef, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Sparkles, Loader2 } from 'lucide-react';
import { Task, CreateTaskInput } from '../../types';
import { CATEGORIES } from '../../services/mock/mockData';
import { useUsers } from '../../hooks/useTasks';
import { useAuth } from '../../context/AuthContext';
import { aiService } from '../../services/aiService';
import { cn } from '../../lib/utils';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';

const taskSchema = z.object({
  title: z
    .string()
    .min(2, 'Title must be at least 2 characters')
    .max(120, 'Title must not exceed 120 characters'),
  description: z.string().max(1000, 'Description must not exceed 1000 characters').optional(),
  priority: z.enum(['low', 'medium', 'high']),
  status: z.enum(['pending', 'in_progress', 'completed']),
  dueDate: z.string().min(1, 'Please select a due date'),
  category: z.string().optional(),
  userId: z.string().optional(),
});

type TaskFormData = z.infer<typeof taskSchema>;

interface TaskFormProps {
  initialData?: Task | null;
  onSubmit: (data: CreateTaskInput) => Promise<void>;
  onCancel: () => void;
  isLoading?: boolean;
}

export const TaskForm: React.FC<TaskFormProps> = ({
  initialData,
  onSubmit,
  onCancel,
  isLoading = false,
}) => {
  const { user: currentUser } = useAuth();
  const { data: users = [] } = useUsers();

  const defaultDueDate =
    initialData?.dueDate || new Date().toISOString().split('T')[0];

  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiFilled, setAiFilled] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isHighlighted, setIsHighlighted] = useState(false);
  const highlightTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
    };
  }, []);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormData>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      title: initialData?.title || '',
      description: initialData?.description || '',
      priority: initialData?.priority || 'medium',
      status: initialData?.status || 'pending',
      dueDate: defaultDueDate,
      category: initialData?.category || 'Project Development',
      userId: initialData?.userId || currentUser?.id || '',
    },
  });

  const watchedTitle = watch('title');
  const hasTitleText = Boolean(watchedTitle && watchedTitle.trim().length > 0);

  const handleFillWithAi = async () => {
    const rawTitle = watchedTitle?.trim();
    if (!rawTitle) return;

    setAiError(null);
    setAiFilled(false);
    setIsAiLoading(true);

    try {
      const task = await aiService.parseTask(rawTitle);
      if (task.title) {
        setValue('title', task.title, { shouldValidate: true });
      }
      if (task.description !== undefined) {
        setValue('description', task.description, { shouldValidate: true });
      }
      if (task.priority) {
        setValue('priority', task.priority, { shouldValidate: true });
      }
      if (task.status) {
        setValue('status', task.status, { shouldValidate: true });
      }
      if (task.due_date) {
        setValue('dueDate', task.due_date, { shouldValidate: true });
      }
      setAiFilled(true);
      setIsHighlighted(true);
      if (highlightTimeoutRef.current) {
        clearTimeout(highlightTimeoutRef.current);
      }
      highlightTimeoutRef.current = setTimeout(() => {
        setIsHighlighted(false);
      }, 1500);
    } catch {
      setAiError("Couldn't fill this with AI. You can fill the form manually.");
    } finally {
      setIsAiLoading(false);
    }
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (!isAiLoading && hasTitleText) {
        handleFillWithAi();
      }
    }
  };

  const handleUserEdit = () => {
    if (aiFilled) setAiFilled(false);
    if (aiError) setAiError(null);
  };

  const onFormSubmit = async (data: TaskFormData) => {
    const assignedUser = users.find((u) => u.id === data.userId);

    await onSubmit({
      title: data.title.trim(),
      description: data.description?.trim() || '',
      priority: data.priority,
      status: data.status,
      dueDate: data.dueDate,
      category: data.category || 'General',
      userId: data.userId || currentUser?.id,
      assignedToName: assignedUser?.name || currentUser?.name || 'Self',
      assignedToAvatar: assignedUser?.avatar || currentUser?.avatar,
    });
  };

  const highlightClass = cn(
    'transition-colors duration-500',
    isHighlighted && 'bg-indigo-50/70 border-indigo-300'
  );

  return (
    <form
      onSubmit={handleSubmit(onFormSubmit)}
      onInputCapture={handleUserEdit}
      onChangeCapture={handleUserEdit}
      className="space-y-4"
    >
      {/* Title */}
      <div className="w-full space-y-1">
        <Input
          label="Task Title *"
          placeholder="What do you need to do? e.g. Finish report by Friday, high priority"
          error={errors.title?.message}
          className={highlightClass}
          {...register('title')}
          onKeyDown={handleTitleKeyDown}
          rightIcon={
            hasTitleText ? (
              <button
                type="button"
                onClick={handleFillWithAi}
                disabled={isAiLoading || isLoading || isSubmitting}
                aria-label="Fill with AI"
                title="Fill with AI (Ctrl+Enter)"
                aria-busy={isAiLoading}
                className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {isAiLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                ) : (
                  <Sparkles className="w-4 h-4 text-indigo-500 hover:text-indigo-600" />
                )}
              </button>
            ) : undefined
          }
        />
        {aiFilled && (
          <p className="text-xs text-slate-500 font-medium">
            Filled by AI. Please review before saving.
          </p>
        )}
        {aiError && (
          <p className="text-xs text-rose-500 font-medium">
            {aiError}
          </p>
        )}
      </div>

      {/* Description */}
      <Textarea
        label="Description (Optional)"
        placeholder="Add context, specifications, checklist or links..."
        rows={3}
        error={errors.description?.message}
        className={highlightClass}
        {...register('description')}
      />

      {/* Assignee Selection (For Admin or general team collaboration) */}
      {users.length > 0 && (
        <Select
          label="Assign To Team Member"
          error={errors.userId?.message}
          {...register('userId')}
        >
          {currentUser && (
            <option value={currentUser.id}>
              Assign to myself ({currentUser.name})
            </option>
          )}
          {users
            .filter((u) => u.id !== currentUser?.id)
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role === 'admin' ? 'Admin Lead' : 'Team Member'})
              </option>
            ))}
        </Select>
      )}

      {/* Priority & Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Select
          label="Priority *"
          error={errors.priority?.message}
          className={highlightClass}
          {...register('priority')}
        >
          <option value="low">Low Priority</option>
          <option value="medium">Medium Priority</option>
          <option value="high">High Priority</option>
        </Select>

        <Select
          label="Status *"
          error={errors.status?.message}
          className={highlightClass}
          {...register('status')}
        >
          <option value="pending">Pending</option>
          <option value="in_progress">In Progress (Currently Working On)</option>
          <option value="completed">Completed</option>
        </Select>
      </div>

      {/* Due Date & Category */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <Input
          type="date"
          label="Due Date *"
          error={errors.dueDate?.message}
          className={highlightClass}
          {...register('dueDate')}
        />

        <Select
          label="Category"
          error={errors.category?.message}
          {...register('category')}
        >
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
          <option value="General">General</option>
        </Select>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-slate-100">
        <Button
          type="button"
          variant="secondary"
          onClick={onCancel}
          disabled={isLoading || isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="primary"
          isLoading={isLoading || isSubmitting}
        >
          {initialData ? 'Update Task' : 'Create Task'}
        </Button>
      </div>
    </form>
  );
};
