import { auth } from '../firebase';

export async function getAuthHeaders(extra = {}) {
  const headers = { 'Content-Type': 'application/json', ...extra };
  const user = auth.currentUser;
  if (user) {
    const token = await user.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function getNormalizedPhone(authUser, userDoc) {
  const raw =
    (authUser && authUser.phoneNumber) ||
    (userDoc && (userDoc.phoneNumber || userDoc.phone)) ||
    '';
  return String(raw).trim();
}
