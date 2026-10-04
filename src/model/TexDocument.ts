export interface TexDocument {
    name: string;
    sizeBytes: number;
    content: string;
}

export function isTexFile(file: File): boolean {
    return file.name.toLowerCase().endsWith(".tex");
}

export async function readTexFile(file: File): Promise<TexDocument> {
    if (!isTexFile(file)) {
        throw new Error("Please choose a .tex file.");
    }

    const content = await file.text();

    return {
        name: file.name,
        sizeBytes: file.size,
        content,
    };
}