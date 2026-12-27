// Fitness tracking service for database operations (with in-memory TTL cache & zero-read merge writes)
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  addDoc,
  query,
  where,
  limit,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { getCached, setCached, invalidateCache } from '../utils/memoryCache';

const PROFILE_TTL_MS = 5 * 60 * 1000;
const LOGS_TTL_MS = 2 * 60 * 1000;

class FitnessService {
  COLLECTIONS = {
    USER_PROFILES: 'userProfiles',
    MEAL_LOGS: 'mealLogs',
    WORKOUT_LOGS: 'workoutLogs',
    USER_GOALS: 'userGoals',
    NUTRITION_DATA: 'nutritionData',
  };

  // Direct merge write: 0 reads + 1 write (saves 50% vs getDoc -> updateDoc/setDoc)
  async saveUserProfile(userId, profileData) {
    try {
      const profileRef = doc(db, this.COLLECTIONS.USER_PROFILES, userId);
      await setDoc(
        profileRef,
        {
          userId,
          ...profileData,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      invalidateCache(`fitnessProfile:${userId}`);
      return { success: true, message: 'Profile saved successfully' };
    } catch (error) {
      console.error('Error saving user profile:', error);
      throw new Error('Failed to save profile: ' + error.message);
    }
  }

  async getUserProfile(userId) {
    const cacheKey = `fitnessProfile:${userId}`;
    const cached = getCached(cacheKey);
    if (cached !== undefined) return cached;

    try {
      const profileSnap = await getDoc(doc(db, this.COLLECTIONS.USER_PROFILES, userId));
      const result = profileSnap.exists()
        ? { success: true, data: profileSnap.data() }
        : { success: false, message: 'Profile not found' };
      return setCached(cacheKey, result, PROFILE_TTL_MS);
    } catch (error) {
      console.error('Error getting user profile:', error);
      throw new Error('Failed to get profile: ' + error.message);
    }
  }

  async logMeal(userId, mealData) {
    try {
      const docRef = await addDoc(collection(db, this.COLLECTIONS.MEAL_LOGS), {
        userId,
        ...mealData,
        loggedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      invalidateCache(`meals:${userId}`);
      return { success: true, message: 'Meal logged successfully', mealId: docRef.id };
    } catch (error) {
      console.error('Error logging meal:', error);
      throw new Error('Failed to log meal: ' + error.message);
    }
  }

  async getUserMeals(userId, limitCount = 50) {
    const cacheKey = `meals:${userId}:${limitCount}`;
    const cached = getCached(cacheKey);
    if (cached !== undefined) return cached;

    try {
      const q = query(
        collection(db, this.COLLECTIONS.MEAL_LOGS),
        where('userId', '==', userId),
        limit(limitCount)
      );
      const querySnapshot = await getDocs(q);
      const meals = querySnapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

      meals.sort((a, b) => {
        const dateA = a.loggedAt ? (a.loggedAt.toDate ? a.loggedAt.toDate() : new Date(a.loggedAt)) : new Date(0);
        const dateB = b.loggedAt ? (b.loggedAt.toDate ? b.loggedAt.toDate() : new Date(b.loggedAt)) : new Date(0);
        return dateB - dateA;
      });

      return setCached(cacheKey, meals, LOGS_TTL_MS);
    } catch (error) {
      console.error('Error getting user meals:', error);
      return [];
    }
  }

  async logWorkout(userId, workoutData) {
    try {
      const docRef = await addDoc(collection(db, this.COLLECTIONS.WORKOUT_LOGS), {
        userId,
        ...workoutData,
        loggedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      invalidateCache(`workouts:${userId}`);
      return { success: true, message: 'Workout logged successfully', workoutId: docRef.id };
    } catch (error) {
      console.error('Error logging workout:', error);
      throw new Error('Failed to log workout: ' + error.message);
    }
  }

  async getUserWorkouts(userId, limitCount = 50) {
    const cacheKey = `workouts:${userId}:${limitCount}`;
    const cached = getCached(cacheKey);
    if (cached !== undefined) return cached;

    try {
      const q = query(
        collection(db, this.COLLECTIONS.WORKOUT_LOGS),
        where('userId', '==', userId),
        limit(limitCount)
      );
      const querySnapshot = await getDocs(q);
      const workouts = querySnapshot.docs.map((d) => ({ id: d.id, ...d.data() }));

      workouts.sort((a, b) => {
        const dateA = a.loggedAt ? (a.loggedAt.toDate ? a.loggedAt.toDate() : new Date(a.loggedAt)) : new Date(0);
        const dateB = b.loggedAt ? (b.loggedAt.toDate ? b.loggedAt.toDate() : new Date(b.loggedAt)) : new Date(0);
        return dateB - dateA;
      });

      return setCached(cacheKey, workouts, LOGS_TTL_MS);
    } catch (error) {
      console.error('Error getting user workouts:', error);
      return [];
    }
  }

  async saveUserGoals(userId, goalsData) {
    try {
      await setDoc(
        doc(db, this.COLLECTIONS.USER_GOALS, userId),
        { userId, ...goalsData, updatedAt: serverTimestamp() },
        { merge: true }
      );
      invalidateCache(`goals:${userId}`);
      return { success: true, message: 'Goals saved successfully' };
    } catch (error) {
      console.error('Error saving user goals:', error);
      throw new Error('Failed to save goals: ' + error.message);
    }
  }

  async getUserGoals(userId) {
    const cacheKey = `goals:${userId}`;
    const cached = getCached(cacheKey);
    if (cached !== undefined) return cached;

    try {
      const goalsSnap = await getDoc(doc(db, this.COLLECTIONS.USER_GOALS, userId));
      const result = goalsSnap.exists()
        ? { success: true, data: goalsSnap.data() }
        : { success: false, message: 'Goals not found' };
      return setCached(cacheKey, result, PROFILE_TTL_MS);
    } catch (error) {
      console.error('Error getting user goals:', error);
      throw new Error('Failed to get goals: ' + error.message);
    }
  }

  async saveNutritionData(userId, nutritionData) {
    try {
      await setDoc(
        doc(db, this.COLLECTIONS.NUTRITION_DATA, userId),
        { userId, ...nutritionData, updatedAt: serverTimestamp() },
        { merge: true }
      );
      invalidateCache(`nutrition:${userId}`);
      return { success: true, message: 'Nutrition data saved successfully' };
    } catch (error) {
      console.error('Error saving nutrition data:', error);
      throw new Error('Failed to save nutrition data: ' + error.message);
    }
  }

  async getNutritionData(userId) {
    const cacheKey = `nutrition:${userId}`;
    const cached = getCached(cacheKey);
    if (cached !== undefined) return cached;

    try {
      const nutritionSnap = await getDoc(doc(db, this.COLLECTIONS.NUTRITION_DATA, userId));
      const result = nutritionSnap.exists()
        ? { success: true, data: nutritionSnap.data() }
        : { success: false, message: 'Nutrition data not found' };
      return setCached(cacheKey, result, PROFILE_TTL_MS);
    } catch (error) {
      console.error('Error getting nutrition data:', error);
      throw new Error('Failed to get nutrition data: ' + error.message);
    }
  }

  async deleteMeal(mealId, userId) {
    if (!mealId) throw new Error('mealId is required');
    await deleteDoc(doc(db, this.COLLECTIONS.MEAL_LOGS, mealId));
    invalidateCache(userId ? `meals:${userId}` : 'meals:');
    return { success: true };
  }

  async deleteWorkout(workoutId, userId) {
    if (!workoutId) throw new Error('workoutId is required');
    await deleteDoc(doc(db, this.COLLECTIONS.WORKOUT_LOGS, workoutId));
    invalidateCache(userId ? `workouts:${userId}` : 'workouts:');
    return { success: true };
  }

  calculateBMR(profile) {
    const { age, gender, height } = profile || {};
    const weight = (profile && (profile.weight || profile.currentWeight)) || 0;
    if (!age || !gender || !height || !weight) return 2200;
    if (gender === 'male') return Math.round(10 * weight + 6.25 * height - 5 * age + 5);
    if (gender === 'female') return Math.round(10 * weight + 6.25 * height - 5 * age - 161);
    return Math.round(10 * weight + 6.25 * height - 5 * age - 78);
  }

  calculateTDEE(bmr, activityLevel) {
    const activityMultipliers = {
      sedentary: 1.2,
      light: 1.375,
      moderate: 1.55,
      active: 1.725,
      veryActive: 1.9,
    };
    return bmr * (activityMultipliers[activityLevel] || 1.2);
  }

  calculateCalorieNeeds(tdee, goal) {
    switch (goal) {
      case 'lose':
        return tdee - 500;
      case 'gain':
        return tdee + 500;
      default:
        return tdee;
    }
  }
}

const fitnessService = new FitnessService();
export default fitnessService;
