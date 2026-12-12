import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Weight as text; null = not measured. */
export function kg(value: number | null | undefined, digits = 3, unit = false): string {
  if (value === null || value === undefined) return "N/A";
  return value.toFixed(digits) + (unit ? " kg" : "");
}
