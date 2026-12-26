import { createHash, timingSafeEqual } from 'node:crypto';
import {
  S3Client,
  ListObjectsV2Command,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const URL_TTL_SECONDS = 3600;
const IMAGE_KEY = /\.jpe?g$/i;

let client;

function getStorage() {
  const {
    S3_REGION: region,
    S3_BUCKET_NAME: bucket,
    S3_ACCESS_KEY_ID: accessKeyId,
    S3_SECRET_ACCESS_KEY: secretAccessKey,
  } = process.env;
  if (!region || !bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('S3 environment variables are not configured');
  }
  client ??= new S3Client({ region, credentials: { accessKeyId, secretAccessKey } });
  return { client, bucket };
}

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function matchesPassword(given, expected) {
  if (typeof given !== 'string') return false;
  const digest = (value) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export async function GET() {
  try {
    const { client: s3, bucket } = getStorage();
    const items = [];
    let ContinuationToken;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, ContinuationToken }));
      items.push(...(page.Contents ?? []));
      ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (ContinuationToken);

    const images = await Promise.all(
      items
        .filter((item) => IMAGE_KEY.test(item.Key ?? ''))
        .map(async (item) => ({
          key: item.Key,
          size: item.Size,
          timestamp: item.LastModified,
          url: await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: item.Key }), {
            expiresIn: URL_TTL_SECONDS,
          }),
        }))
    );
    return json({ images });
  } catch (err) {
    console.error('Listing images failed:', err);
    return json({ error: 'list_failed' }, 500);
  }
}

export async function DELETE(request) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return json({ error: 'delete_disabled' }, 503);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }
  if (!matchesPassword(body?.password, expected)) return json({ error: 'unauthorized' }, 401);
  if (typeof body.key !== 'string' || !IMAGE_KEY.test(body.key)) {
    return json({ error: 'invalid_key' }, 400);
  }

  try {
    const { client: s3, bucket } = getStorage();
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: body.key }));
    return json({ ok: true });
  } catch (err) {
    console.error('Deleting image failed:', err);
    return json({ error: 'delete_failed' }, 500);
  }
}
