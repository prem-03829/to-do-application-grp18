import { useState, useEffect } from 'react';
import { DailyPlanResponse } from '../types';

export interface SavedDailyPlan {
  date: string; // YYYY-MM-DD local date
  startTime: string;
  endTime: string;
  summary: string;
  provider?: string;
  plan: DailyPlanResponse['plan'];
  savedAt: string; // ISO string
}

export const getTodayLocalDate = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getDailyPlanStorageKey = (userId?: string | number): string => {
  const uid = userId ? String(userId) : 'guest';
  const today = getTodayLocalDate();
  return `taskflow_daily_plan_${uid}_${today}`;
};

const PLAN_EVENT_NAME = 'taskflow_daily_plan_updated';

export const dailyPlanStore = {
  save(
    userId: string | number | undefined,
    data: {
      startTime: string;
      endTime: string;
      summary: string;
      provider?: string;
      plan: DailyPlanResponse['plan'];
    }
  ): SavedDailyPlan | null {
    try {
      const today = getTodayLocalDate();
      const savedPlan: SavedDailyPlan = {
        date: today,
        startTime: data.startTime,
        endTime: data.endTime,
        summary: data.summary,
        provider: data.provider,
        plan: data.plan,
        savedAt: new Date().toISOString(),
      };

      const key = getDailyPlanStorageKey(userId);
      localStorage.setItem(key, JSON.stringify(savedPlan));

      // Clean up previous days' plans for this user if any exist
      dailyPlanStore.cleanupOldPlans(userId, today);

      // Dispatch event for cross-component immediate update
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(PLAN_EVENT_NAME, { detail: { plan: savedPlan } })
        );
      }

      return savedPlan;
    } catch (err) {
      console.warn('Unable to save daily plan to localStorage:', err);
      return null;
    }
  },

  load(userId: string | number | undefined): SavedDailyPlan | null {
    try {
      const today = getTodayLocalDate();
      const key = getDailyPlanStorageKey(userId);
      const raw = localStorage.getItem(key);

      // Clean up old plans for this user
      dailyPlanStore.cleanupOldPlans(userId, today);

      if (!raw) return null;

      const parsed: SavedDailyPlan = JSON.parse(raw);
      if (parsed.date !== today) {
        localStorage.removeItem(key);
        return null;
      }

      return parsed;
    } catch (err) {
      console.warn('Unable to load daily plan from localStorage:', err);
      return null;
    }
  },

  clear(userId: string | number | undefined): void {
    try {
      const key = getDailyPlanStorageKey(userId);
      localStorage.removeItem(key);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(PLAN_EVENT_NAME, { detail: { plan: null } })
        );
      }
    } catch (err) {
      console.warn('Unable to clear daily plan from localStorage:', err);
    }
  },

  cleanupOldPlans(userId: string | number | undefined, todayDate: string): void {
    try {
      const uid = userId ? String(userId) : 'guest';
      const prefix = `taskflow_daily_plan_${uid}_`;
      const keysToRemove: string[] = [];

      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(prefix)) {
          const datePart = k.slice(prefix.length);
          if (datePart !== todayDate) {
            keysToRemove.push(k);
          }
        }
      }

      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage access issues
    }
  },

  subscribe(callback: (plan: SavedDailyPlan | null) => void): () => void {
    const handleEvent = (e: Event) => {
      const customEvent = e as CustomEvent<{ plan: SavedDailyPlan | null }>;
      callback(customEvent.detail.plan);
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key && e.key.startsWith('taskflow_daily_plan_')) {
        // Reload triggered from another tab
        callback(null);
      }
    };

    if (typeof window !== 'undefined') {
      window.addEventListener(PLAN_EVENT_NAME, handleEvent);
      window.addEventListener('storage', handleStorage);
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener(PLAN_EVENT_NAME, handleEvent);
        window.removeEventListener('storage', handleStorage);
      }
    };
  },
};

/**
 * React hook for accessing and keeping in sync with today's saved daily plan.
 */
export function useDailyPlan(userId?: string | number) {
  const [dailyPlan, setDailyPlan] = useState<SavedDailyPlan | null>(() =>
    dailyPlanStore.load(userId)
  );

  useEffect(() => {
    // Sync on mount or userId change
    setDailyPlan(dailyPlanStore.load(userId));

    // Subscribe to in-app changes
    const unsubscribe = dailyPlanStore.subscribe((updatedPlan) => {
      if (updatedPlan === null) {
        // If null or cross-tab update, reload for current user
        setDailyPlan(dailyPlanStore.load(userId));
      } else {
        setDailyPlan(updatedPlan);
      }
    });

    return unsubscribe;
  }, [userId]);

  return {
    dailyPlan,
    savePlan: (data: {
      startTime: string;
      endTime: string;
      summary: string;
      provider?: string;
      plan: DailyPlanResponse['plan'];
    }) => dailyPlanStore.save(userId, data),
    clearPlan: () => dailyPlanStore.clear(userId),
    reloadPlan: () => setDailyPlan(dailyPlanStore.load(userId)),
  };
}
