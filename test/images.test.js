import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { S3Client } from '@aws-sdk/client-s3';
import { GET, DELETE } from '../api/images.js';

let sent;
let reply;

beforeEach(() => {
  Object.assign(process.env, {
    S3_REGION: 'ap-northeast-2',
    S3_BUCKET_NAME: 'test-bucket',
    S3_ACCESS_KEY_ID: 'test-id',
    S3_SECRET_ACCESS_KEY: 'test-secret-value',
    ADMIN_PASSWORD: 'correct-password',
  });
  sent = [];
  reply = () => ({});
  S3Client.prototype.send = async (command) => {
    sent.push({ name: command.constructor.name, input: command.input });
    return reply(command);
  };
});

const remove = (body) =>
  DELETE(
    new Request('http://localhost/api/images', {
      method: 'DELETE',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );

test('lists every page, keeps only JPEGs, and never returns the secret', async () => {
  const LastModified = new Date('2026-01-01T00:00:00Z');
  reply = ({ input }) =>
    input.ContinuationToken
      ? { Contents: [{ Key: 'b.JPEG', Size: 2, LastModified }] }
      : {
          Contents: [
            { Key: 'cam/a.jpg', Size: 1, LastModified },
            { Key: 'notes.txt', Size: 9, LastModified },
          ],
          IsTruncated: true,
          NextContinuationToken: 'next',
        };
  const response = await GET();
  const text = await response.text();
  assert.equal(response.status, 200);
  assert.deepEqual(JSON.parse(text).images.map((i) => i.key), ['cam/a.jpg', 'b.JPEG']);
  assert.match(JSON.parse(text).images[0].url, /X-Amz-Signature=/);
  assert.ok(!text.includes('test-secret-value'));
});

test('reports failure without leaking details', async () => {
  reply = () => {
    throw new Error('internal detail');
  };
  const response = await GET();
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: 'list_failed' });
});

test('rejects deletion without the right password', async () => {
  for (const password of [undefined, '', 'wrong', 123]) {
    assert.equal((await remove({ key: 'a.jpg', password })).status, 401);
  }
  assert.equal(sent.length, 0);
});

test('disables deletion when no admin password is configured', async () => {
  delete process.env.ADMIN_PASSWORD;
  assert.equal((await remove({ key: 'a.jpg', password: '' })).status, 503);
  assert.equal(sent.length, 0);
});

test('rejects malformed bodies and non-image keys', async () => {
  assert.equal((await remove('not json')).status, 400);
  assert.equal((await remove({ key: 'notes.txt', password: 'correct-password' })).status, 400);
  assert.equal((await remove({ password: 'correct-password' })).status, 400);
  assert.equal(sent.length, 0);
});

test('deletes the requested image with the right password', async () => {
  assert.equal((await remove({ key: 'cam/a.jpg', password: 'correct-password' })).status, 200);
  assert.deepEqual(sent, [
    { name: 'DeleteObjectCommand', input: { Bucket: 'test-bucket', Key: 'cam/a.jpg' } },
  ]);
});
