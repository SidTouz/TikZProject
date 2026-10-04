import { useState } from "react";
import { readTexFile, type TexDocument } from "../model/TexDocument";

export function useTexDocument() {
    const [texDocument, setTexDocument] = useState<TexDocument | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function loadFile(file: File) {
        try {
            const loaded = await readTexFile(file);
            setTexDocument(loaded);
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Could not read the file.");
        }
    }

    return { texDocument, error, loadFile };
}