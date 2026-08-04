const URL_BATCH_SIZE = 500

function createVisitRow(visit) {
    let item = document.createElement("div")
    item.className = "flexitem"

    let titleEl = document.createElement("div")
    titleEl.className = "visit-title"
    titleEl.textContent = visit.title !== "" ? visit.title : visit.url

    let urlLine = document.createElement("div")
    let urlLabel = document.createElement("span")
    urlLabel.className = "field"
    urlLabel.textContent = "URL: "
    let link = document.createElement("a")
    link.href = visit.url
    link.textContent = visit.url
    urlLine.append(urlLabel, link)

    let timeLine = document.createElement("div")
    let timeLabel = document.createElement("span")
    timeLabel.className = "field"
    timeLabel.textContent = "Visited: "
    let timeEl = document.createElement("span")
    timeEl.textContent = new Date(visit.visitTime).toString()
    timeLine.append(timeLabel, timeEl)

    item.append(titleEl, urlLine, timeLine)
    return item
}

function flattenAndSortBatch(urlRecords) {
    let visits = []
    for (let i = 0; i < urlRecords.length; i++) {
        let record = urlRecords[i]
        let title = record.Title || ""
        let url = record.URL
        let visitTimes = record.Visits || []
        for (let j = 0; j < visitTimes.length; j++) {
            visits.push({ url: url, title: title, visitTime: visitTimes[j] })
        }
    }
    visits.sort(function(a, b) {
        return b.visitTime - a.visitTime
    })
    return visits
}

function shouldSkipCursor(cursor, resumeKey, resumePrimaryKey) {
    if (resumeKey === null) {
        return false
    }
    if (cursor.key > resumeKey) {
        return true
    }
    if (cursor.key < resumeKey) {
        return false
    }
    return cursor.primaryKey >= resumePrimaryKey
}

function displayData() {
    let container = document.getElementById("mains")
    let openRequest = indexedDB.open("HoardDB")
    openRequest.onupgradeneeded = function() {
        let db = openRequest.result
        let store = db.createObjectStore("HoardOS", {keyPath: "URL"})
        store.createIndex("LatestVisitIDX", "LatestVisit", {unique: false})
        store.createIndex("TitleIDX", "Title", {unique: false})
    }
    openRequest.onsuccess = function() {
        let db = openRequest.result
        let resumeKey = null
        let resumePrimaryKey = null
        let loading = false
        let exhausted = false

        let sentinel = document.createElement("div")
        sentinel.id = "lazy-sentinel"
        sentinel.className = "lazy-sentinel"
        container.append(sentinel)

        function appendVisitRows(urlRecords) {
            let visits = flattenAndSortBatch(urlRecords)
            let frag = document.createDocumentFragment()
            for (let i = 0; i < visits.length; i++) {
                frag.append(createVisitRow(visits[i]))
            }
            container.insertBefore(frag, sentinel)
        }

        function finishExhausted() {
            exhausted = true
            loading = false
            sentinel.hidden = true
            observer.disconnect()
        }

        function loadNextBatch() {
            if (exhausted || loading) {
                return
            }
            loading = true

            let tx = db.transaction("HoardOS", "readonly")
            let store = tx.objectStore("HoardOS")
            let index = store.index("LatestVisitIDX")
            let range = resumeKey === null
                ? IDBKeyRange.lowerBound(0)
                : IDBKeyRange.upperBound(resumeKey)
            let cursorReq = index.openCursor(range, "prev")
            let batch = []

            cursorReq.onsuccess = function() {
                let cursor = cursorReq.result
                if (!cursor) {
                    if (batch.length > 0) {
                        appendVisitRows(batch)
                    }
                    finishExhausted()
                    return
                }

                if (shouldSkipCursor(cursor, resumeKey, resumePrimaryKey)) {
                    cursor.continue()
                    return
                }

                batch.push(cursor.value)

                if (batch.length >= URL_BATCH_SIZE) {
                    resumeKey = cursor.key
                    resumePrimaryKey = cursor.primaryKey
                    appendVisitRows(batch)
                    loading = false
                    return
                }

                cursor.continue()
            }

            cursorReq.onerror = function() {
                finishExhausted()
            }
        }

        let observer = new IntersectionObserver(function(entries) {
            for (let i = 0; i < entries.length; i++) {
                if (entries[i].isIntersecting) {
                    loadNextBatch()
                }
            }
        }, { rootMargin: "200px" })

        observer.observe(sentinel)
        loadNextBatch()
    }
}

window.onload = function() {
    displayData()
}
