import type { User } from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

import { db } from '../config/firebase';

const USERS_COLLECTION = 'users';
export const ADMIN_UID = '1mFLSJqu0STLHkrr8GCSOhKgOFN2';

export type UserRole = 'admin' | 'student';

export const ensureUserRole = async (user: User): Promise<UserRole> => {
  const userRef = doc(db, USERS_COLLECTION, user.uid);
  const snapshot = await getDoc(userRef);
  const authEmail = user.email?.trim() ?? '';
  const isConfiguredAdmin = user.uid === ADMIN_UID;

  if (snapshot.exists()) {
    const role = snapshot.data().role;
    if (isConfiguredAdmin) {
      if (role !== 'admin') {
        await updateDoc(userRef, { role: 'admin', email: authEmail });
      }
      return 'admin';
    }
    if (role === 'admin') return 'admin';
    if (role !== 'student') {
      throw new Error('Tài khoản chưa có role hợp lệ trong Firestore.');
    }
    return 'student';
  }

  const role: UserRole = isConfiguredAdmin ? 'admin' : 'student';
  await setDoc(userRef, { email: authEmail, role });
  return role;
};
