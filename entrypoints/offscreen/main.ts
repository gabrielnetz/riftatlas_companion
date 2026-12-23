import { CREATE_BLOB_URL, type CreateBlobUrlMessage } from '@/src/shell/messages';

// Only the latest blob is kept: each download starts right away, minutes
// before the next game can end.
let latestBlobUrl: string | undefined;

browser.runtime.onMessage.addListener((message: CreateBlobUrlMessage, _sender, sendResponse) => {
  if (message.type !== CREATE_BLOB_URL) return;
  if (latestBlobUrl) URL.revokeObjectURL(latestBlobUrl);
  latestBlobUrl = URL.createObjectURL(new Blob([message.json], { type: 'application/json' }));
  sendResponse(latestBlobUrl);
});
