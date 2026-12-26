/** Contact phone numbers are optional Indian mobile numbers, with an optional +91 prefix. */
export function isValidMobileNumber(value) {
    const compact = value.trim().replaceAll(/[\s-]/g, "");
    return compact === "" || /^(\+91)?[6-9]\d{9}$/.test(compact);
}
export const MOBILE_NUMBER_ERROR = "Enter a valid 10-digit Indian mobile number, optionally with +91.";
