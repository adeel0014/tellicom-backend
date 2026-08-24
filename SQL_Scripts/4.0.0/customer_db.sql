-- OMNI-22437 Added new column 'answer_text' in table Evaluation_Questions

ALTER TABLE Evaluation_Questions ADD COLUMN answer_text VARCHAR(128) NOT NULL AFTER question_text;

-- OMNI-22302 Added contact-wise widget for supervisor evaluation dashboard

INSERT INTO DashboardWidget (Name) 
VALUES
('contact-wise-evaluation');

-- OMNI-22449 Added new table 'Permissions' to store permission details

CREATE TABLE Permissions (
    Id VARCHAR(36) NOT NULL,
    Name VARCHAR(100) NOT NULL,
    Description VARCHAR(255),

    PRIMARY KEY (Id),
    UNIQUE KEY uk_permissions_name (Name)
) ENGINE=InnoDB;

-- OMNI-22449 Added new table 'Permission_Associations' to link permissions with various permissioned objects

CREATE TABLE Permission_Associations (
    Id VARCHAR(36) NOT NULL,
    PermissionId VARCHAR(36) NOT NULL,
    ObjectType ENUM('ROUTING_PROFILE', 'QUEUE', 'AGENT') NOT NULL,
    ObjectId VARCHAR(100) NOT NULL,

    PRIMARY KEY (Id),
    CONSTRAINT fk_permission_associations_permission
        FOREIGN KEY (PermissionId)
        REFERENCES Permissions (Id),

    UNIQUE KEY uk_permission_object (
        PermissionId,
        ObjectType,
        ObjectId
    )
) ENGINE=InnoDB;

-- OMNI-22297 Insert permissions for AI Suggestion Access

INSERT INTO Permissions (Id, Name, Description)
VALUES (
    UUID(),
    'AI_SUGGESTION_ACCESS',
    'Allows access to AI suggestion features'
);

-- OMNI-22297 Added new configuration entries for AI Suggestions Access Control

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES

-- AI Suggestions Access Control toggle
('AISuggestionsAccessControl', '0', 'System'),
 
-- Queue based AI Suggestion Access toggle
('QueueBasedAIAccess', '0', 'System'),

-- Agent based AI Suggestion Access toggle
('AgentBasedAIAccess', '0', 'System');
-- OMNI-22297 Added new entries in Admin_Configurations_V2 for feature toggles

INSERT INTO Admin_Configurations_V2 (configName, value, role)
VALUES
    ('EvaluationsManagement', '0', 'System'),
    ('TwitterManagement', '0', 'System'),
    ('CasesManagement', '0', 'System');
