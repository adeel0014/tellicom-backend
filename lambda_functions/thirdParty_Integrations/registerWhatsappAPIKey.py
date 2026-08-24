#!/usr/bin/env python3
# coding: utf-8
import requests
import os
import json

global url
global payload
global headers
def lambda_handler(event, context):
    print("event",event);
    
    apiKey = event["apiKey"]
    
    print("API KEY",apiKey)
    
    url = "https://waba-sandbox.360dialog.io/v1/configs/webhook"
    
    webhookURL = os.environ['webhookURL']
    payload ={
        "url" : webhookURL
    }
    payload = json.dumps(payload)
    
    headers = {
        'D360-Api-Key': event["apiKey"],
        'Content-Type': "application/json",
    }

    response = requests.post(url, data=payload, headers=headers)

    print(response.status_code)
    print(response.json())
