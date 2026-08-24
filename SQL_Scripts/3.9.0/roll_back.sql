--  Omningage DB
ALTER TABLE Phone_Book
DROP COLUMN is_public;

-- from useraccount DB
DROP TABLE IF EXISTS `UserFeedback`;

ALTER TABLE AISuggestions
DROP COLUMN channel;

ALTER TABLE UserAccounts.LLMConfiguration
DROP COLUMN email,
DROP COLUMN chat;


