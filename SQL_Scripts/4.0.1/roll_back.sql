-- OMNI-22596 Drop Table AgentLLMTokenConsumption --

DROP TABLE IF EXISTS AgentLLMTokenConsumption;

-- OMNI-22596 Drop Columns from Admin_Configurations_V2 --

DELETE FROM Admin_Configurations_V2
WHERE configName = 'AgentTokenBaseAiAccessControl'
OR configName = 'AgentTokenLimitValue';