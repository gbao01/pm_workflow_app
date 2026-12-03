import { describe, it, expect, vi } from 'vitest';
import { createChatSender } from '@/chat/client';

function fakeChat(dm: unknown) {
  return {
    spaces: {
      findDirectMessage: vi.fn().mockResolvedValue({ data: dm }),
      messages: { create: vi.fn().mockResolvedValue({ data: {} }) },
    },
  };
}

describe('createChatSender', () => {
  it('postToSpace creates a message in the space', async () => {
    const chat = fakeChat({});
    await createChatSender('{}', chat as never).postToSpace('spaces/AAA', 'hi');
    expect(chat.spaces.messages.create).toHaveBeenCalledWith({ parent: 'spaces/AAA', requestBody: { text: 'hi' } });
  });

  it('postToUserDm finds the DM then posts', async () => {
    const chat = fakeChat({ name: 'spaces/DM1' });
    await createChatSender('{}', chat as never).postToUserDm('users/x', 't');
    expect(chat.spaces.findDirectMessage).toHaveBeenCalledWith({ name: 'users/x' });
    expect(chat.spaces.messages.create).toHaveBeenCalledWith({ parent: 'spaces/DM1', requestBody: { text: 't' } });
  });

  it('throws Vietnamese error when no DM space', async () => {
    const chat = fakeChat({});
    await expect(createChatSender('{}', chat as never).postToUserDm('users/x', 't')).rejects.toThrow(
      'Không tìm thấy tin nhắn riêng với users/x — người này cần mở chat với bot trước',
    );
    expect(chat.spaces.messages.create).not.toHaveBeenCalled();
  });

  it('throws same error when findDirectMessage rejects', async () => {
    const chat = fakeChat({});
    chat.spaces.findDirectMessage.mockRejectedValue(new Error('404'));
    await expect(createChatSender('{}', chat as never).postToUserDm('users/x', 't')).rejects.toThrow(/Không tìm thấy tin nhắn riêng với users\/x/);
  });
});

describe('createChatSender service account JSON', () => {
  it('throws a clear error without echoing the invalid JSON', () => {
    let err: unknown;
    try {
      createChatSender('{"private_key": "SECRET');
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe('GOOGLE_SERVICE_ACCOUNT_JSON không phải JSON hợp lệ');
  });
});
