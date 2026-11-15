//AI USE DISCLOSURE:
// During the preparation of this work, Chase Lewis used Claude to help implement the exportTikZ function.
// Chase Lewis reviewed and evaluated the AI-generated output and takes responsibility for the final submitted work.

/**
 * Takes a string of TeX code and opens a new browser tab to Overleaf
 * with the code preloaded in a new project.
 * @param code string of TeX code currently in textarea
 * @returns nothing
 */
function exportTikZ(code: string) {
    // Check if the code is empty or only contains whitespace
    if (!code.trim()) { 
        alert('Please enter or upload code before exporting.');
        return;
    }
    try {
        // Create form that POSTs to Overleaf and opens the result in a new tab as Overleaf Project
        const TikZForm = document.createElement('form');
        TikZForm.method = 'POST';
        TikZForm.action = 'https://www.overleaf.com/docs'; // Overleaf's endpoint for creating new projects with preloaded content
        TikZForm.target = '_blank'; // Open the form submission in a new tab
        TikZForm.style.display = 'none'; // Ensure the form is never visible on the page
        // Create a textarea to hold the TeX code to be sent to Overleaf
        const TikZCode = document.createElement('textarea');
        TikZCode.name = 'snip'; // The name attribute is required by Overleaf to recognize the content being sent
        TikZCode.value = code;
        TikZForm.appendChild(TikZCode); // Add the TeX code to the form as a textarea
        // Create a hidden input to specify the file name for the TeX code in Overleaf
        const formName = document.createElement('input');
        formName.type = 'hidden'; // Hidden input to specify the file name for the TeX code in Overleaf
        formName.name = 'snip_name'; // The name attribute is required by Overleaf to take the file name being sent
        formName.value = 'modifiedTeXCode.tex'; // The default file name for the TeX code in the new Overleaf project
        TikZForm.appendChild(formName); // include the file name in the form submission
        // Append the form to the document body, submit it, and then remove it to clean up
        document.body.appendChild(TikZForm);
        TikZForm.submit();
        document.body.removeChild(TikZForm);
    } 
    // Catch any errors that occur during the export process
    catch (error) {
        alert(`Export failed. ${error}`);
    }
}

export default exportTikZ; //export function for use in other files, such as App.tsx