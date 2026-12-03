import { google } from 'googleapis';

export interface ChatSender {
  postToSpace(spaceName: string, text: string): Promise<void>;
  postToUserDm(userName: string, text: string): Promise<void>;
}

/** Subset of google.chat('v1') used by the sender (injectable for tests). */
export interface ChatApi {
  spaces: {
    findDirectMessage(params: { name: string }): Promise<{ data: { name?: string | null } }>;
    messages: {
      create(params: { parent: string; requestBody: { text: string } }): Promise<unknown>;
    };
  };
}

function parseServiceAccount(json: string): object {
  try {
    return JSON.parse(json);
  } catch {
    // Never echo the original parse error: it may contain part of the private key.
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON không phải JSON hợp lệ');
  }
}

export function createChatSender(serviceAccountJson: string, chatApi?: ChatApi): ChatSender {
  const chat: ChatApi =
    chatApi ??
    (google.chat({
      version: 'v1',
      auth: new google.auth.GoogleAuth({
        credentials: parseServiceAccount(serviceAccountJson),
        scopes: ['https://www.googleapis.com/auth/chat.bot'],
      }),
    }) as unknown as ChatApi);

  async function postToSpace(spaceName: string, text: string): Promise<void> {
    await chat.spaces.messages.create({ parent: spaceName, requestBody: { text } });
  }

  return {
    postToSpace,
    async postToUserDm(userName, text) {
      const notFound = () =>
        new Error(`Không tìm thấy tin nhắn riêng với ${userName} — người này cần mở chat với bot trước`);
      let space: string | null | undefined;
      try {
        space = (await chat.spaces.findDirectMessage({ name: userName })).data.name;
      } catch {
        throw notFound();
      }
      if (!space) throw notFound();
      await postToSpace(space, text);
    },
  };
}
