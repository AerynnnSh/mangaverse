import { notFound } from "next/navigation";
import Link from "next/link";
import { lookup } from "@/lib/sources";
import { card, nearby, titlePath } from "@/lib/model";
import { Reader } from "@/components/reader";

export default async function Read({
  params,
}: {
  params: Promise<{ source: string; id: string; chapter: string }>;
}) {
  const { source, id, chapter } = await params;
  const match = await lookup(source, id, chapter);
  if (!match) notFound();
  const { title, adapter } = match;
  const { chapters } = await adapter.feed(id);
  const { current, prev, next } = nearby(chapters, chapter);
  if (!current?.hosted)
    return (
      <div className="wrap py-24">
        <h1 className="section-title">Chapter unavailable</h1>
        <p className="muted my-5">
          {current?.external
            ? "This release is hosted externally."
            : "This chapter isn’t available to read here."}
        </p>
        <Link className="btn" prefetch={false} href={titlePath(title)}>
          Title details
        </Link>
      </div>
    );
  return (
    <Reader key={current.id} title={card(title)} current={current} prev={prev?.id} next={next?.id} />
  );
}
