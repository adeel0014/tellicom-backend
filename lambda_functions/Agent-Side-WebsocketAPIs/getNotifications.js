exports.handler = async (event) => {
    console.log('Events:', event);
    return {
        statusCode: 200,
        body: JSON.stringify({ data: '', action: "ack" })
    };
};
