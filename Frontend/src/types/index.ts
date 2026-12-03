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

export interface DailyPlanItem {
  taskId: string | number;
  start: string; // HH:MM
  end: string;   // HH:MM
  note: string;
}

export interface DailyPlanResponse {
  summary: string;
  plan: DailyPlanItem[];
  provider: 'groq' | 'gemini' | 'none' | string;
}

export interface AdminSummaryAttention {
  name: string;
  reason: string;
}

export interface AdminSummaryContent {
  headline: string;
  highlights: string[];
  needsAttention: AdminSummaryAttention[];
}

export interface AdminSummaryStats {
  totals: {
    totalUsers: number;
    totalTasks: number;
    pending: number;
    in_progress: number;
    completed: number;
    overdue: number;
    completionRate: number;
  };
  users: Array<{
    id: string;
    name: string;
    total: number;
    pending: number;
    in_progress: number;
    completed: number;
    overdue: number;
  }>;
}

export interface AdminSummaryResponse {
  summary: AdminSummaryContent;
  stats: AdminSummaryStats;
  provider: 'gemini' | 'groq' | 'none' | string;
}

export interface ParsedTask {
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'in_progress' | 'completed';
  due_date: string | null;
}

export type AssistantIntent = 'add_task' | 'daily_plan' | 'other';

export interface AssistantResponse {
  intent: AssistantIntent;
  task?: ParsedTask;
  reply?: string;
  provider?: string;
}



