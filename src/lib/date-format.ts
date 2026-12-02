const UTC_DATETIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/;

export function formatUtcDateTime(
  value: Date | string | null | undefined
): string {
  if (!value) return "—";

  const normalizedValue =
    typeof value === "string" && UTC_DATETIME_PATTERN.test(value)
      ? `${value.replace(" ", "T")}Z`
      : value;
  const date =
    normalizedValue instanceof Date
      ? normalizedValue
      : new Date(normalizedValue);

  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}
