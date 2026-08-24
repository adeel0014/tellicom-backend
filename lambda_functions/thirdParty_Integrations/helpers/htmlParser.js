/**
 * Library-based HTML parser using cheerio
 * Replaces fragile string-based parsing with robust DOM manipulation
 */

const cheerio = require('rds/node_modules/cheerio');
const { logEmailProcessing } = require('./emailSafetyHelpers');

/**
 * Parse email HTML using cheerio library (for Gmail IMAP provider)
 * Removes quoted content, replaces inline image CIDs
 * @param {string} html - Raw HTML content from email
 * @param {string} subject - Email subject (for forward detection)
 * @param {Array} inlineImages - Array of S3 URLs for inline images
 * @returns {Promise<string>} Cleaned HTML with quotes removed and CIDs replaced
 */
async function parseEmailHtmlLibrary(html, subject = '', inlineImages = []) {
  try {
    // Validate input
    if (!html || typeof html !== 'string') {
      logEmailProcessing('library_parse_empty_input', {}, { 
        htmlType: typeof html 
      });
      return '';
    }
    // HTML is already parsed by simpleParser in getEmailV2.js
    let cleanedHtml = html;
    
    if (!cleanedHtml || cleanedHtml.trim() === '') {
      logEmailProcessing('library_no_html_content', { subject: subject?.substring(0, 50) }, {});
      return '';
    }

    // Forward emails: preserve full content (business requirement)
    const isForwarded = /(fwd?:|forwarded|fw:)/i.test(subject);
    if (isForwarded) {
      logEmailProcessing('library_forward_detected', { 
        subject: subject?.substring(0, 50) 
      }, { 
        action: 'preserve_full_html',
        htmlLength: cleanedHtml.length 
      });
      return cleanedHtml;
    }

    // Load HTML into cheerio DOM
    const $ = cheerio.load(cleanedHtml, {
      decodeEntities: true,   // Decode HTML entities (&lt; → <, &gt; → >, etc.)
      xmlMode: false,         // HTML mode, not XML
      lowerCaseTags: false    // Preserve original tag case
    });

    logEmailProcessing('library_html_loaded_to_dom', { 
      subject: subject?.substring(0, 50) 
    }, { 
      originalLength: html.length,
      parsedLength: cleanedHtml.length 
    });

    // Replace cid: references with S3 URLs for inline images
    const imagesReplaced = replaceCidReferences($, inlineImages);

    // Get cleaned HTML from DOM
    const finalHtml = $.html();

    logEmailProcessing('library_parse_complete', { 
      subject: subject?.substring(0, 50) 
    }, {
      originalLength: html.length,
      cleanedLength: finalHtml.length,
      reductionPercent: ((1 - finalHtml.length / html.length) * 100).toFixed(2),
      imagesReplaced
    });
    return finalHtml;

  } catch (err) {
    logEmailProcessing('library_parse_error', { 
      subject: subject?.substring(0, 50) 
    }, {
      errorMessage: err.message,
      errorStack: err.stack,
      htmlLength: html?.length
    });

    // Fallback: return original HTML (no data loss)
    return html;
  }
}

/**
 * Replace cid: references in img tags with S3 URLs
 * Fixes the "first image only" bug in old implementation
 * Works for emails from ANY provider (Gmail, Yahoo, Outlook, etc.)
 * @param {CheerioAPI} $ - Cheerio instance
 * @param {Array} inlineImages - Array of S3 URLs in order
 * @returns {number} Number of images replaced
 */
function replaceCidReferences($, inlineImages) {
  if (!Array.isArray(inlineImages) || inlineImages.length === 0) {
    return 0;
  }

  let replacedCount = 0;

  // Find all img tags with src starting with "cid:"
  $('img[src^="cid:"]').each(function(index) {
    const cidSrc = $(this).attr('src');
    const cid = cidSrc.replace('cid:', '');
    
    // Get corresponding S3 URL (by index order)
    const imageUrl = inlineImages[index];
    
    if (imageUrl) {
      // Replace cid: with S3 URL
      $(this).attr('src', imageUrl);
      replacedCount++;
      
      logEmailProcessing('library_cid_replaced', {}, {
        cid,
        url: imageUrl.substring(0, 60),
        imageIndex: index
      });
    } else {
      logEmailProcessing('library_cid_missing_url', {}, {
        cid,
        imageIndex: index,
        availableUrls: inlineImages.length
      });
    }
  });

  logEmailProcessing('library_cid_replacement_complete', {}, {
    totalImages: inlineImages.length,
    replacedCount,
    allReplaced: replacedCount === inlineImages.length
  });

  return replacedCount;
}

/**
 * Extract clean user-typed message from Outlook email HTML
 */
function extractCleanEmailBody(html) {
  if (!html || typeof html !== 'string') {
    return '';
  }

  const $ = cheerio.load(html, { decodeEntities: true });

  // Remove quoted replies/forwards
  $('#divRplyFwdMsg').remove();
  $('hr').each(function() {
    $(this).nextAll().remove();
    $(this).remove();
  });

  // Remove signatures
  $('[id$="Signature"]').remove();

  // Fallback cleanup
  $('table, img').remove();
  $('a[href^="http"]').remove();

  // Extract text from body
  let text = $('body').text() || $.text();

  // Normalize whitespace
  text = text
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}


module.exports = {
  parseEmailHtmlLibrary,
  replaceCidReferences,
  extractCleanEmailBody
};
