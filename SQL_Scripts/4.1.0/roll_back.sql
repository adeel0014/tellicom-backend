-- Rollback script for CRM form tables and indexes
-- Execute in reverse order of creation

-- Drop indexes first
DROP INDEX IF EXISTS idx_field_form ON CRM_Form_Field;
DROP INDEX IF EXISTS idx_section_form ON CRM_Form_Section;

-- Drop tables in reverse order (child tables first due to foreign key constraints)
DROP TABLE IF EXISTS CRM_Data;
DROP TABLE IF EXISTS CRM_Form_Field;
DROP TABLE IF EXISTS CRM_Form_Section;
DROP TABLE IF EXISTS CRM_Form;

----migration script to restore the data from backup table to original table

DELETE FROM CRM_Form_Field WHERE form_id = @form_id;
DELETE FROM CRM_Form_Section WHERE form_id = @form_id;
DELETE FROM CRM_Form WHERE id = @form_id;

---migrating data back to original tables from backup tables agent side

DELETE FROM CRM_Data WHERE form_id = @form_id;
