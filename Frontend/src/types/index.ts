export type TaskStatus = 'pending' | 'in_progress' | 'completed';
export type TaskPriority = 'low' | 'medium' | 'high';
export type UserRole = 'user' | 'admin';

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string; // YYYY-MM-DD
  createdAt: string; // ISO string
  category?: string;
  userId?: string;
  assignedToName?: string;
  assignedToAvatar?: string;
}

export type CreateTaskInput = Omit<Task, 'id' | 'createdAt'>;
export type UpdateTaskInput = Partial<CreateTaskInput>;

export interface TaskFiltersState {
  search: string;
  status: TaskStatus | 'all';
  priority: TaskPriority | 'all';
  category: string | 'all';
  sortBy: 'dueDate' | 'createdAt' | 'priority' | 'title';
  sortOrder: 'asc' | 'desc';
  userId?: string | 'all';
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  role: UserRole;
  department?: string;
  joinedAt?: string;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface DashboardStats {
  total: number;
  pending: number;
  inProgress: number;
  completed: number;
  completionRate: number;
  dueToday: number;
  upcomingCount: number;
}

export interface UserProgress {
  user: User;
  totalTasks: number;
  inProgressTasks: Task[];
  otherTasks: Task[];
  completedCount: number;
  pendingCount: number;
  inProgressCount: number;
  completionRate: number;
}

export interface TaskReassignmentRecord {
  id: string;
  taskId: string;
  fromUser: { id: string; name: string } | null;
  toUser: { id: string; name: string } | null;
  reassignedBy: { id: string; name: string } | null;
  reason: string;
  reassignedAt: string;
}
