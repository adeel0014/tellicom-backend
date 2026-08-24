const rds = require("rds");
let conDB;
exports.handler = async (event, context) => {
    try {
        const db_creds = await rds.getSecret(process.env.secretName);
        conDB = await rds.createConnectionwithDB(JSON.parse(db_creds));
        await Promise.all([
            deleteStats('Agent_Stats'),
            deleteStats('Agent_Evaluation_Stats'),
        ]);
        await rds.endConnection(conDB);
        // Return a success message
        return {
            statusCode: 200,
            message: "Stats Reset Successfully!"
        };
    } catch (error) {
        console.error('Error Resetting stats:', error);
        if (conDB) {
            await rds.endConnection(conDB);
        }
        return {
            statusCode: 500,
            message: "Error processing the request"
        };
    }
};

const deleteStats = async (tableName) => {
    try {
        let sql;
        if (tableName === 'Agent_Evaluation_Stats') {
            sql = `UPDATE ${tableName}
                SET 
                    AvgEvaluationScore = NULL,
                    AvgWeightedEvaluationScore = NULL,
                    AutomaticFailPercent = NULL,
                    EvaluationsPerformed = NULL
                WHERE AgentId IS NOT NULL AND EvaluationFormId IS NOT NULL;`;
        } else {
            sql = `DELETE FROM ${tableName};`;
        }
        await rds.getRecordFromRDS(conDB, sql);
        console.log(`${tableName} deleted successfully!`);
    } catch (error) {
        console.log(`Error While Resetting ${tableName} records:`, { error, tableName });
    }
};