export const DHULE_ALLOWED_PINCODES = ['424001', '424002'];
export const DHULE_RESTRICTION_MESSAGE =
  'Sorry! Sudhir Super Shop currently delivers only in Dhule (424001 and 424002).';

export function normalizePincode(pincode = '') {
  return String(pincode || '').replace(/\s+/g, '');
}

export function isServiceablePincode(pincode = '') {
  return DHULE_ALLOWED_PINCODES.includes(normalizePincode(pincode));
}
