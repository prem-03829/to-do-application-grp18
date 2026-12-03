import { apiClient } from '../lib/api';
import { AdminSummaryResponse, AssistantResponse, DailyPlanResponse, ParsedTask } from '../types';

export type { ParsedTask };

export const aiService = {
  /**
   * Send unstructured text to the backend Gemini AI parse-task endpoint.
   * This request always goes to the real backend API (via apiClient).
   */
  async parseTask(text: string): Promise<ParsedTask> {
    const response = await apiClient.post<{ task: ParsedTask }>('/ai/parse-task', { text });
    return response.data.task;
  },

  /**
   * Send a task title to the backend Gemini AI describe-task endpoint
   * to get a short, relevant description.
   */
  async describeTask(title: string): Promise<string> {
    const response = await apiClient.post<{ description: string }>('/ai/describe-task', { title });
    return response.data.description;
  },

  /**
   * Request a daily plan timetable from Groq (with Gemini fallback)
   * for the user's uncompleted tasks.
   */
  async dailyPlan(startTime?: string, endTime?: string): Promise<DailyPlanResponse> {
    const payload: { startTime?: string; endTime?: string } = {};
    if (startTime) payload.startTime = startTime;
    if (endTime) payload.endTime = endTime;
    const response = await apiClient.post<DailyPlanResponse>('/ai/daily-plan', payload);
    return response.data;
  },

  /**
   * Request an executive team progress summary for administrators.
   * Only accessible to logged-in admin users.
   */
  async adminSummary(): Promise<AdminSummaryResponse> {
    const response = await apiClient.get<AdminSummaryResponse>('/ai/admin-summary');
    return response.data;
  },

  /**
   * Send a chat message to the floating AI assistant.
   */
  async assistant(message: string): Promise<AssistantResponse> {
    const response = await apiClient.post<AssistantResponse>('/ai/assistant', { message });
    return response.data;
  },
};
