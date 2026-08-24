const fs = require('fs').promises;
const path = require('path');
const pdfParse = require('rds/node_modules/pdf-parse'); // PDF -> text
const mammoth = require('rds/node_modules/mammoth'); // DOCX -> text
const WordExtractor = require('rds/node_modules/word-extractor'); // DOC -> text
const csvParser = require('rds/node_modules/csv-parser');
const rds = require("rds");
const {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const { SQSClient, SendMessageCommand } = require("@aws-sdk/client-sqs");

const s3 = new S3Client();
const sqs = new SQSClient();

exports.handler = async (event, context) => {
  context.callbackWaitsForEmptyEventLoop = false;
  try {
    const record = event.Records[0];
    const bucketName = record.s3.bucket.name;
    const objectKey = decodeURIComponent(record.s3.object.key.replace(/\+/g, ' '));

    console.log(`Processing file: ${objectKey}`);

    const ext = path.extname(objectKey).toLowerCase();
    const supportedFormats = ['.pdf', '.docx', '.doc', '.csv'];
    if (!supportedFormats.includes(ext)) {
      if(ext.includes('.txt')) {
        const customerId = extractCustomerIdFromKey(objectKey);
        const newFilename = path.basename(objectKey);
        const txtFileUrl = `s3://${bucketName}/${objectKey}`;
        await sendToSQS(txtFileUrl, customerId, newFilename);
        return;
      }
      console.log(`Skipping unsupported format: ${ext}`);
      return;
    }
    // Extract text based on type
    let extractedText;
    const extractStart = Date.now();
    
    switch (ext) {
      case '.pdf':
        extractedText = await extractFromPDFBuffer(bucketName, objectKey);
        break;
      case '.docx':
        extractedText = await extractFromDOCX(bucketName, objectKey);
        break;
      case '.doc':
        extractedText = await extractFromDOC(bucketName, objectKey);
        break;
      case '.csv':
        extractedText = await extractFromCSV(bucketName, objectKey);
        break;
    }

    const extractTime = Date.now() - extractStart;
    console.log(`Text extracted in ${extractTime}ms, ${extractedText.length} characters`);

    // Upload extracted text
    const txtKey = objectKey.replace(/\.[^/.]+$/, '.txt');
    await uploadToS3(bucketName, txtKey, extractedText);
    console.log(`Uploaded: ${txtKey}`);

    // Update database record
    const customerId = extractCustomerIdFromKey(objectKey);
    const originalFilename = path.basename(objectKey);
    const newFilename = path.basename(txtKey);
    const textSize = Buffer.byteLength(extractedText, 'utf8').toString();
    
    await updateDatabaseRecord(customerId, originalFilename, newFilename, textSize);
    console.log(`DB updated for customer: ${customerId}`);

    // Send message to SQS with the new txt file S3 URL
    const txtFileUrl = `s3://${bucketName}/${txtKey}`;
    await sendToSQS(txtFileUrl, customerId, newFilename);
    console.log(`Sent to SQS: ${txtFileUrl}`);

    // Delete original file
    await deleteFromS3(bucketName, objectKey);
    console.log(`Completed: ${newFilename}`);

  } catch (error) {
    console.error('Error stack:', error.stack,error);
  }
};

/** ----------------- HELPER FUNCTIONS ----------------- **/

// Extract CustomerId from S3 key path: knowledge-base/{customerId}/filename
function extractCustomerIdFromKey(key) {
  const parts = key.split('/');
  if (parts.length >= 2 && parts[0] === 'knowledge-base') {
    return parts[1];
  }
  throw new Error(`Unable to extract CustomerId from key: ${key}`);
}


// Update database record with new filename, mimetype, size, and URL
async function updateDatabaseRecord(customerId, originalFilename, newFilename, newSize) {
  try {
    const getUrlQuery = `SELECT Url FROM KnowledgeBaseFiles WHERE CustomerId = ? AND Name = ?`;
    const conDB = await rds.createConnectionwithDB(customerId, false);
    const result = await rds.getRecordFromRDS(conDB, getUrlQuery, [customerId, originalFilename]);
    
    let newUrl = '';
    if (result && result.length > 0 && result[0].Url) {
      newUrl = result[0].Url.replace(/\.[^/.]+$/, '.txt');
    }
    
    const query = `UPDATE KnowledgeBaseFiles SET Name = ?, Url = ?, MimeType = ?, FileSize = ? WHERE CustomerId = ? AND Name = ?`;
    await rds.getRecordFromRDS(conDB, query, [newFilename, newUrl, "text/plain", newSize, customerId, originalFilename]);
    await rds.endConnection(conDB);
  } catch (error) {
    console.error('DB update failed:', error.message);
    throw error;
  }
}

async function downloadFileFromS3(bucket, key) {
  const command = new GetObjectCommand({ Bucket: bucket, Key: key });
  const response = await s3.send(command);

  const chunks = [];
  for await (const chunk of response.Body) {
    chunks.push(chunk);
  }
  const buffer = Buffer.concat(chunks);
  return buffer;
}

async function uploadToS3(bucket, key, content) {
  const command = new PutObjectCommand({
    Bucket: bucket,
    Key: key,
    Body: content,
    ContentType: 'text/plain',
  });
  const result = await s3.send(command);
  return result;
}

async function deleteFromS3(bucket, key) {
  const command = new DeleteObjectCommand({ Bucket: bucket, Key: key });
  const result = await s3.send(command);
  return result;
}

async function sendToSQS(s3Url, customerId, filename) {
  const sqsUrl = process.env.kbGeminiSQSURL;
  if (!sqsUrl) {
    throw new Error('kbGeminiSQSURL environment variable not set');
  }

  const messageBody = JSON.stringify({
    s3Url: s3Url,
    customerId: customerId,
    filename: filename,
    timestamp: new Date().toISOString()
  });

  const command = new SendMessageCommand({
    QueueUrl: sqsUrl,
    MessageBody: messageBody,
  });

  const result = await sqs.send(command);
  console.log(`SQS MessageId: ${result.MessageId}`);
  return result;
}

/** ----------------- TEXT EXTRACTION ----------------- **/

// PDF via buffer, avoids /tmp and supports timeout
async function extractFromPDFBuffer(bucket, key) {
  const buffer = await downloadFileFromS3(bucket, key);
  console.log(`Parsing PDF: ${buffer.length} bytes`);

  const data = await Promise.race([
    pdfParse(buffer),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("PDF parse timeout after 1min")), 100000)
    ),
  ]);

  return data.text.trim();
}

// DOCX via /tmp
async function extractFromDOCX(bucket, key) {
  const tempPath = `/tmp/${path.basename(key)}`;
  const buffer = await downloadFileFromS3(bucket, key);
  await fs.writeFile(tempPath, buffer);
  console.log(`Extracting DOCX: ${buffer.length} bytes`);

  const result = await mammoth.extractRawText({ path: tempPath });
  
  // Cleanup
  try {
    await fs.unlink(tempPath);
  } catch (e) {
    console.error('DOCX cleanup failed:', e.message);
  }
  
  return result.value.trim();
}

// DOC via /tmp
async function extractFromDOC(bucket, key) {
  const tempPath = `/tmp/${path.basename(key)}`;
  const buffer = await downloadFileFromS3(bucket, key);
  await fs.writeFile(tempPath, buffer);
  console.log(`Extracting DOC: ${buffer.length} bytes`);

  const extractor = new WordExtractor();
  const extracted = await extractor.extract(tempPath);
  const text = extracted.getBody().trim();
  
  // Cleanup
  try {
    await fs.unlink(tempPath);
  } catch (e) {
    console.error('DOC cleanup failed:', e.message);
  }
  
  return text;
}

// CSV via /tmp
async function extractFromCSV(bucket, key) {
  const tempPath = `/tmp/${path.basename(key)}`;
  const buffer = await downloadFileFromS3(bucket, key);
  await fs.writeFile(tempPath, buffer);
  console.log(`Parsing CSV: ${buffer.length} bytes`);

  return new Promise((resolve, reject) => {
    const rows = [];
    const fsSync = require('fs');

    fsSync.createReadStream(tempPath)
      .pipe(csvParser())
      .on('data', row => {
        const rowText = Object.entries(row).map(([k, v]) => `${k}: ${v}`).join(', ');
        rows.push(rowText);
      })
      .on('end', () => {
        console.log(`CSV parsed: ${rows.length} rows`);
        // Cleanup
        try {
          fsSync.unlinkSync(tempPath);
        } catch (e) {
          console.error('CSV cleanup failed:', e.message);
        }
        
        resolve(rows.join('\n'));
      })
      .on('error', err => {
        console.error('CSV parse error:', err.message);
        reject(err);
      });
  });
}
