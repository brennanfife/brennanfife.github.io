import { formatDate, type Post } from "@/lib/posts";

/** The publish date, and the date of the last change if it is later. */
export function PostDates({ date, updated }: Pick<Post, "date" | "updated">) {
  return (
    <>
      Posted <time dateTime={date}>{formatDate(date)}</time>
      {updated > date && (
        <>
          <br />
          Updated <time dateTime={updated}>{formatDate(updated)}</time>
        </>
      )}
    </>
  );
}
