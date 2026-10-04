import { useRef, type ChangeEvent } from "react";

interface Props {
    onFileSelected: (file: File) => void;
}

export function FileUploadView({ onFileSelected }: Props) {
    const inputRef = useRef<HTMLInputElement>(null);

    function handleButtonClick() {
        inputRef.current?.click();
    }

    function handleChange(event: ChangeEvent<HTMLInputElement>) {
        const file = event.target.files?.[0];
        if (file) onFileSelected(file);
        event.target.value = ""; // lets the user re-select the same file later
    }

    return (
        <>
            <button type="button" onClick={handleButtonClick}>
                Upload file
            </button>
            <input
                ref={inputRef}
                type="file"
                accept=".tex"
                onChange={handleChange}
                hidden
            />
        </>
    );
}