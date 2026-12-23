import { CREATE_BLOB_URL, type CreateBlobUrlMessage } from '@/src/shell/messages';

// Service workers cannot create blob URLs, and data URLs over 2 MB fail, so
// an offscreen document turns the JSON into a blob URL for the download.
export async function saveToDownloads(filename: string, json: string): Promise<void> {
  if (!(await browser.offscreen.hasDocument())) {
    await browser.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: [browser.offscreen.Reason.BLOBS],
      justification: 'Create blob URLs for replay downloads',
    });
  }
  const message: CreateBlobUrlMessage = { type: CREATE_BLOB_URL, json };
  const url: string = await browser.runtime.sendMessage(message);
  await browser.downloads.download({ url, filename, conflictAction: 'overwrite', saveAs: false });
}
