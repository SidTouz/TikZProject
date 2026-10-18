//AI USE DISCLOSURE:
// During the preparation of this work, Chase Lewis used Claude to help implement the exportFile function.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

/**
 * Takes a string of TeX code and opens a new browser tab to Overleaf
 * with the code preloaded in a new project.
 * @param code string of TeX code currently in textarea
 * @returns nothing
 */
function exportFile(code: string) {
    // Check if the code is empty or only contains whitespace
    if (!code.trim()) { 
        alert('Please enter or upload code before exporting.');
        return;
    }
    try {
 // Hidden form that POSTs to Overleaf and opens the result in a new tab
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = 'https://www.overleaf.com/docs';
        form.target = '_blank';
        form.style.display = 'none';

        // Textarea (as in Overleaf's docs) preserves newlines in the TeX source
        const snip = document.createElement('textarea');
        snip.name = 'snip';
        snip.value = code;
        form.appendChild(snip);

        // File name in the new project
        const name = document.createElement('input');
        name.type = 'hidden';
        name.name = 'snip_name';
        name.value = 'modifiedTeXCode.tex';
        form.appendChild(name);

        // Form must be in the DOM to submit in some browsers
        document.body.appendChild(form);
        form.submit();
        document.body.removeChild(form);
    } 
    // Catch any errors that occur during the export process
    catch (error) {
        alert(`Export failed. ${error}`);
    }
}

export default exportFile; //export function for use in other files, such as App.tsx