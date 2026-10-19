import { useState } from "react";
import { readTexFile, type TexDocument } from "../model/TexDocument";

// AI USE DISCLOSURE:
// During the preparation of this work, Kessler Teague used Claude to help design and implement the file upload module controller.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

/**
 * React hook for managing TeX document state and file loading.
 * Handles file upload, error states, and document storage.
 */

// Custom hook that manages the loaded TeX document and any errors
export function useTexDocument() {
    // Current loaded document (null if none loaded)
    const [texDocument, setTexDocument] = useState<TexDocument | null>(null);
    // Error message from file loading (null if no error)
    const [error, setError] = useState<string | null>(null);

    // Asynchronously loads a .tex file and updates state
    async function loadFile(file: File) {
        try {
            const loaded = await readTexFile(file);
            setTexDocument(loaded);
            setError(null); // Clear any previous errors
        } catch (e) {
            // Set error message if loading fails
            setError(e instanceof Error ? e.message : "Could not read the file.");
        }
    }

    return { texDocument, error, loadFile };
}