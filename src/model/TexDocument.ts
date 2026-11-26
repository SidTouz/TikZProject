// AI USE DISCLOSURE:
// During the preparation of this work, Kessler Teague used Claude to help design and implement the file upload module.
// Kessler Teague reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

/**
 * Handles .tex file validation and reading for the TikZ editor.
 * Provides type definition and utilities for processing uploaded LaTeX files.
 */

// Maximum allowed .tex upload size (2 MB) to prevent UI/memory exhaustion
export const MAX_TEX_FILE_BYTES = 2 * 1024 * 1024;

// Represents a LaTeX document with metadata
export interface TexDocument {
    name: string;
    sizeBytes: number;
    content: string;
}

// Validates file has .tex extension (case-insensitive)
export function isTexFile(file: File): boolean {
    return file.name.toLowerCase().endsWith(".tex");
}

// Reads a .tex file and returns a TexDocument object
// Throws error if file is not a .tex file or exceeds the size limit
export async function readTexFile(file: File): Promise<TexDocument> {
    if (!isTexFile(file)) {
        throw new Error("Please choose a .tex file.");
    }

    if (file.size > MAX_TEX_FILE_BYTES) {
        throw new Error("File is too large. Maximum supported .tex size is 2 MB.");
    }

    // Read file content as text
    const content = await file.text();

    return {
        name: file.name,
        sizeBytes: file.size,
        content,
    };
}