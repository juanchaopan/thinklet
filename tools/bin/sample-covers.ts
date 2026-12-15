import { uploadSampleCovers } from '../../apps/api/test/support/sample-covers.ts';

// `task dev` runs this before the cover import to put the sample books'
// covers from apps/api/test/fixtures/sample-covers/ into the local storage
// of the .env file, as a content publish puts covers into a deployed
// bucket. The cover import then reads them from there.

/** The value of a variable the upload cannot run without. */
function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === '') {
    throw new Error(`${name} is not set; copy it from .env.example to .env`);
  }
  return value;
}

const uploaded = await uploadSampleCovers({
  endpoint: required('S3_ENDPOINT'),
  region: required('S3_REGION'),
  bucket: required('S3_BUCKET'),
  accessKeyId: required('S3_ACCESS_KEY_ID'),
  secretAccessKey: required('S3_SECRET_ACCESS_KEY'),
  forcePathStyle: process.env['S3_FORCE_PATH_STYLE'] === 'true',
});
console.log(`Uploaded the covers of ${uploaded} sample books into the local storage`);
