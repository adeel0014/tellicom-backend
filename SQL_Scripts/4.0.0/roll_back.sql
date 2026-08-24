--- OMNI-22437 Drop column named 'answer_text'

ALTER TABLE Evaluation_Questions DROP COLUMN IF EXISTS answer_text;
