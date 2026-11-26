/**
 * Takes a string of TeX code and prompts the browser to download it as a .tex file
 * and then writes the TeX code to a file 
 * based on browser download settings.
 * @param code string of TeX code currently in textarea
 * @returns nothing
 */
function downloadFile(code: string) {
    // Check if the code is empty or only contains whitespace
    if (!code.trim()) { 
        alert('Please enter or upload code before downloading.');
        return;
    }
    try {
        // Create a Blob object that contains the TeX code for use in creating a downloadable file
        const file = new Blob([code], {type:'text/plain'});
        // Create an HTML anchor element for download
        const downloadLink = document.createElement('a');
        // Create temporary URL for the file
        const objectUrl = URL.createObjectURL(file);
        downloadLink.href = objectUrl;
        // default name for new .tex file to be saved as
        downloadLink.download = 'modifiedTeXCode.tex';
        // Trigger download by simulating a click on the HTML anchor element
        downloadLink.click();
        // Release the temporary Blob URL after triggering download
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } 
    // Catch any errors that occur during the download process
    catch (error) {
        alert(`Download failed. ${error}`);
    }
}

export default downloadFile; //export function for use in other files, such as App.tsx