#!/bin/bash

DESCRIPTION="Automated Deployment"
STAGE_DESCRIPTION="${ENV}-Stage"

# Fetch all WebSocket APIs with names starting with "om-saas"
WS_API_IDS=$(aws apigatewayv2 get-apis \
    --region "$AWS_DEFAULT_REGION" \
    --profile "$ORG-$ENV-$ACCOUNT" \
    --query "Items[?ProtocolType=='WEBSOCKET' && starts_with(Name, 'om-saas')].ApiId" \
    --output text)

if [ $? -ne 0 ]; then
    echo "Error: Failed to fetch WebSocket API IDs"
    exit 1
fi

if [ -z "$WS_API_IDS" ]; then
    echo "No WebSocket APIs found with prefix 'om-saas'."
    exit 0
fi

echo "Found WebSocket APIs with prefix 'om-saas': $WS_API_IDS"

# Loop through each WebSocket API ID and create a deployment
for WS_API_ID in $WS_API_IDS; do
    echo "======================================================"
    
    # Fetch API name for display
    WS_API_NAME=$(aws apigatewayv2 get-api \
        --api-id "$WS_API_ID" \
        --region "$AWS_DEFAULT_REGION" \
        --profile "$ORG-$ENV-$ACCOUNT" \
        --query "Name" \
        --output text)
    
    echo "*** Creating deployment for WebSocket API: $WS_API_NAME (ID: $WS_API_ID) ***"
    echo ""
    
    aws apigatewayv2 create-deployment \
        --api-id "$WS_API_ID" \
        --stage-name "$ENV" \
        --region "$AWS_DEFAULT_REGION" \
        --description "$DESCRIPTION" \
        --profile "$ORG-$ENV-$ACCOUNT"
    
    if [ $? -ne 0 ]; then
        echo "Error: Failed to create deployment for API ID: $WS_API_ID"
        continue
    fi

    echo "Deployment created successfully for WebSocket API: $WS_API_NAME (ID: $WS_API_ID)"
    echo "======================================================"
    sleep 4s
done

echo "All WebSocket deployments completed for APIs with prefix 'om-saas'."
