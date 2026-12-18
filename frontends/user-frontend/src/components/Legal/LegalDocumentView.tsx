import {useSearchParams} from "react-router-dom";
import { useEffect, useState, type ReactNode } from "react";
import { getCurrentDocuments,getPublishedVersion } from "@/api/legal";
import { draftBannerText, isDraft, parseLegalBody, type LegalDocument } from "@/utils/legalDocuments";

/** Renders the stored body blocks of a legal document. */
export function LegalBody({ body }: { body: string }) {
    return (
        <>
            {parseLegalBody(body).map((block, index) => {
                if (block.kind === "heading") {
                    return <h2 key={index} className="text-2xl font-bold text-foreground">{block.text}</h2>;
                }
                if (block.kind === "list") {
                    return (
                        <ul key={index} className="list-disc ml-6 space-y-2">
                            {block.items.map((item, i) => <li key={i}>{item}</li>)}
                        </ul>
                    );
                }
                return <p key={index}>{block.text}</p>;
            })}
        </>
    );
}

export function DraftBanner({ doc }: { doc: LegalDocument }) {
    if (!isDraft(doc)) return null;
    return (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-500/10 px-5 py-4 text-caution">
            <p className="font-semibold">Draft document</p>
            <p className="mt-1">{draftBannerText(doc)}</p>
        </div>
    );
}

/**
 * The current published version of a legal document category, with a DRAFT
 * banner while counsel approval has not been recorded. ``fallback`` renders
 * when nothing is published (or the server cannot be reached).
 */
export function LegalDocumentView({ category, fallback }: { category: string; fallback: ReactNode }) {
    const [params]=useSearchParams();
    const version=params.get("version");
    const [doc, setDoc] = useState<LegalDocument | null>(null);
    const [state, setState] = useState<"loading" | "ready" | "missing">("loading");

    useEffect(() => {
        let active = true;
        setState("loading");
        (version?getPublishedVersion(version).then(doc=>({documents:[doc]})):getCurrentDocuments({ categories: [category] }))
            .then((res) => {
                if (!active) return;
                const found = res.documents.find((d) => d.category === category) ?? null;
                setDoc(found);
                setState(found ? "ready" : "missing");
            })
            .catch(() => {
                if (active) setState("missing");
            });
        return () => {
            active = false;
        };
    }, [category,version]);

    if (state === "loading") {
        return <article className="wrap blockSection min-h-[50vh]" aria-busy="true"><h1>{category==="TERMS_OF_SERVICE"?"Terms of service":category==="PRIVACY_POLICY"?"Privacy policy":"Risk disclosure"}</h1><p>Retrieving the current document and review status…</p></article>;
    }
    if(version && (state==="missing"||!doc||doc.category!==category||doc.doc_id!==version))return <article className="wrap blockSection"><h1>Requested version unavailable</h1><p>Return to registration and reload the documents before accepting.</p></article>;
    if (state === "missing" || !doc) return <>{fallback}</>;

    return (
        <div className="bg-card">
            <article className="max-w-3xl mx-auto px-6 pt-32 pb-24 space-y-6 text-foreground leading-relaxed">
                <header className="space-y-3">
                    <h1 className="text-4xl font-bold text-foreground">{doc.title}</h1>
                    <p className="text-sm text-muted-foreground">
                        {version?"Requested version ":"Version "}{doc.version} · published {new Date(doc.published_at).toLocaleDateString()}
                    </p>
                </header>
                <DraftBanner doc={doc} />
                <LegalBody body={doc.body} />
            </article>
        </div>
    );
}
