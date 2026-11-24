import { apiClient } from '../lib/api';

export interface ParsedTask {
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'in_progress' | 'completed';
  due_date: string | null;
}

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
};
