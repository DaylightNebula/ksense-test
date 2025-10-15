import axios from 'axios';

require('dotenv').config();

const API_KEY: string | undefined = process.env.API_KEY;
const API_URL: string = "https://assessment.ksensetech.com/api";

type Patient = {
    patient_id: string,
    name: string,
    age: string,
    gender: string,
    blood_pressure: string,
    temperature: string,
    visit_date: string,
    diagnosis: string,
    medications: string
};

type PatientsResponse = {
    data: Patient[],
    pagination: PageInfo
};

type PageInfo = {
    page: number,
    limit: number,
    total: number,
    totalPages: number,
    hasNext: boolean,
    hasPrevious: boolean
};

type SortedPatients = {
    high_risk_patients: string[],
    fever_patients: string[],
    data_quality_issues: string[]
};

async function main() {
    // make sure API key was set
    if (API_KEY == undefined) {
        console.error("No API_KEY environment variable provided.");
        return;
    }
    
    // setup axios API client
    const apiClient = axios.create({
        baseURL: API_URL,
        headers: {
            'x-api-key': API_KEY,
        },
    });

    // fetch initial patients
    let patients: Patient[] = [];
    var page = 1;
    var hasNext = true;
    while (hasNext) {
        // fail safe if this spins out of control
        if (page > 100)
            break;

        // fetch patients page from API
        let data = await fetch(apiClient, "/patients?page=" + page + "&limit=20", API_KEY) as PatientsResponse;

        // extend patients list with our new patients
        patients.push(...data.data);

        // increment page and check if we have a next page
        page += 1;
        hasNext = data.pagination.hasNext;
    }

    // setup lists for tracking high risk, fever, and data quality patients
    let highRiskPatients: string[] = [];
    let feverPatients: string[] = [];
    let dataQualityIssues: string[] = [];

    // for each patient, check if they meet the high risk, fever, or data quality conditions
    patients.forEach((patient: Patient) => {
        var score = 0;
        var hasDataQualityIssues = false;

        // check if the users temperature is at or above 99.6
        let temp = convertStringSafely(patient.temperature);
        if (temp == null) {
            hasDataQualityIssues = true;
        } else if (temp >= 101) {
            score += 2;
            feverPatients.push(patient.patient_id);
        } else if (temp >= 99.6) {
            score += 1;
            feverPatients.push(patient.patient_id);
        }

        // check for blood pressure risk
        if (patient.blood_pressure != null && patient.blood_pressure.includes("/")) {
            // tokenize input and attempt to convert systolic and diastolic blood pressures to numbers
            let tokens = patient.blood_pressure.split("/");
            let systolic = convertStringSafely(tokens[0]);
            let diastolic = convertStringSafely(tokens[1]);

            // score blood pressures
            if (systolic == null || diastolic == null) {
                hasDataQualityIssues = true;
            } else if (systolic >= 140 || diastolic >= 90) {
                score += 3;
            } else if (systolic >= 130 || diastolic >= 80) {
                score += 2;
            } else if (systolic >= 120 && diastolic >= 80) {
                score += 1;
            }
        } else {
            hasDataQualityIssues = true;
        }

        // check for age risk
        let age = convertStringSafely(patient.age);
        if (age == null) hasDataQualityIssues = true;
        else if (age > 65) score += 2;
        else if (age >= 40) score += 1;

        // add to high risk and data quality lists if needed
        if (score >= 4) {
            highRiskPatients.push(patient.patient_id);
        }
        if (hasDataQualityIssues) {
            dataQualityIssues.push(patient.patient_id);
        }
    });

    // attempt to send in submission with sorted patients
    try {
        let submission: SortedPatients = {
            high_risk_patients: highRiskPatients,
            fever_patients: feverPatients,
            data_quality_issues: dataQualityIssues
        };
        let response = await apiClient.post("/submit-assessment", submission);
        console.log("Response: ", JSON.stringify(response.data));
    } catch (error) {
        if (axios.isAxiosError(error)) {
            console.error('Axios error:', error.message);
            console.error('Response:', error.response?.data);
        }
        throw error;
    }
}

/**
 * Quick utility function to attempt to convert a string to a number that will return
 * null if the given value cannot be converted to a number safely.
 * 
 * @param value - The value to attempt to convert to a number.
 * @returns A number if the value was successfully converted, or null if unsuccessful.
 */
function convertStringSafely(value: string): number | null {
    if (value == undefined || value == null || value == "") return null;
    let parsed = Number(value);
    if (isNaN(parsed)) return null;
    else return parsed;
}

/**
 * Quick utility function to make a request to a given URL using the given API
 * key in the 'x-api-key' header.
 * 
 * @param url       - The URL to send the request too.
 * @param apiKey    - The API key to send in the 'x-api-key' header.
 * @returns The return data from the URL.
 * @throws If the data is not properly returned from the URL.
 */
async function fetch(client: axios.AxiosInstance, url: string, apiKey: string): Promise<any> {
  try {
    const response = await client.get(url, {
      headers: {
        'x-api-key': apiKey,
      },
    });
    
    return response.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      console.error('Axios error:', error.message);
      console.error('Response:', error.response?.data);
    }
    throw error;
  }
}

main();